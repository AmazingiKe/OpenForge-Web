/**
 * Timeline 浮动小地图导航组件
 * 职责：右下角浮动面板鸟瞰图，支持点击/拖拽快速跳转；双层 Canvas 分离静态任务层与动态视窗层
 * 场景：大量任务时快速定位目标区域，类似 Houdini 节点编辑器的 Minimap 悬浮面板
 * 可替换性：通过 MinimapHandle ref 命令式驱动，零 React 重渲染压力；onNavigate 回调与父组件解耦
 */
import React, {
  useRef,
  useEffect,
  useCallback,
  useImperativeHandle,
  forwardRef,
} from 'react';
import type { Project, MinimapPosition } from '@/shared/types';
import { parseISO } from '@/shared/constants';
import type { ProcessedRow } from './types';
import { getTaskStartOffsetDays, getTaskDuration } from './utils';
import {
  MINIMAP_HEIGHT,
  MINIMAP_PANEL_HEIGHT,
  MINIMAP_PANEL_WIDTH,
  MINIMAP_DEFAULT_RIGHT,
  MINIMAP_DEFAULT_BOTTOM,
  MINIMAP_DRAG_MIN_OFFSET,
  SIDEBAR_WIDTH,
} from './constants';

/** 可见行的 Y 偏移快照（由 Timeline.tsx 预计算，避免 Minimap 重建分组逻辑） */
export interface MinimapRow {
  row: ProcessedRow;
  /** 该行在内容区的 Y 起始像素 */
  y: number;
}

/** 命令式 Handle：由父组件直接调用，绕过 React 渲染链 */
export interface MinimapHandle {
  /** 仅更新视窗矩形（滚动/平移时调用，零 React 重渲染） */
  updateViewport: (vpLeft: number, scrollTop: number) => void;
  /** 更新视口可见尺寸（ResizeObserver 触发，替代 state） */
  setViewportSize: (contentWidth: number, height: number) => void;
}

// 小地图面板内侧边栏区域固定宽度（视觉标识用，非比例映射）
const MINIMAP_SIDEBAR_W = 36;

/** 面板位置解析：null 表示默认右下角停靠 */
function resolvePosition(pos: MinimapPosition | null): MinimapPosition {
  if (pos === null) {
    return { right: MINIMAP_DEFAULT_RIGHT, bottom: MINIMAP_DEFAULT_BOTTOM };
  }
  return pos;
}

/** 钳制面板位置：右下锚 + 双向夹逼，保证四边不出容器 */
function clampPosition(pos: MinimapPosition, container: HTMLElement): MinimapPosition {
  const maxRight = Math.max(MINIMAP_DRAG_MIN_OFFSET, container.clientWidth - MINIMAP_PANEL_WIDTH);
  const maxBottom = Math.max(MINIMAP_DRAG_MIN_OFFSET, container.clientHeight - MINIMAP_PANEL_HEIGHT);
  return {
    right: Math.min(Math.max(pos.right, MINIMAP_DRAG_MIN_OFFSET), maxRight),
    bottom: Math.min(Math.max(pos.bottom, MINIMAP_DRAG_MIN_OFFSET), maxBottom),
  };
}

interface TimelineMinimapProps {
  minimapRows: MinimapRow[];
  totalContentHeight: number;
  dates: Date[];
  colWidth: number;
  /** 初始视口值（首次渲染用，后续通过 handle 更新） */
  initialVpLeft: number;
  initialScrollTop: number;
  initialViewportContentWidth: number;
  initialViewportHeight: number;
  projects: Project[];
  /** 持久化的面板位置；null = 默认右下角停靠 */
  position: MinimapPosition | null;
  /** 标题栏拖拽松手时回调（commit + 触发个人偏好持久化） */
  onPositionChange: (pos: MinimapPosition) => void;
  /** 拖拽过程中每帧调用（命令式，不触发 React 重渲染） */
  onNavigateLive: (contentLeft: number, scrollTop: number) => void;
  /** 点击空白区 / 松手时调用（触发 React state 更新） */
  onNavigate: (contentLeft: number, scrollTop: number) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onClose: () => void;
}

export const TimelineMinimap = forwardRef<MinimapHandle, TimelineMinimapProps>(
  (
    {
      minimapRows,
      totalContentHeight,
      dates,
      colWidth,
      initialVpLeft,
      initialScrollTop,
      initialViewportContentWidth,
      initialViewportHeight,
      projects,
      position,
      onPositionChange,
      onNavigateLive,
      onNavigate,
      onDragStart,
      onDragEnd,
      onClose,
    },
    ref
  ) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const overlayRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);

    // 静态任务层（离屏 Canvas，仅在数据变化时重建）
    const offscreenRef = useRef<HTMLCanvasElement | null>(null);

    // 视口位置 ref（不触发重渲染）
    const vpLeftRef = useRef(initialVpLeft);
    const scrollTopRef = useRef(initialScrollTop);

    // 视口尺寸 ref（ResizeObserver 更新，不走 state）
    const viewportContentWidthRef = useRef(initialViewportContentWidth);
    const viewportHeightRef = useRef(initialViewportHeight);

    // RAF 防重复调度
    const rafPendingRef = useRef(false);

    // 拖拽视窗矩形状态
    const isDraggingRef = useRef(false);
    const dragStartMouseXRef = useRef(0);
    const dragStartMouseYRef = useRef(0);
    const dragStartVpLeftRef = useRef(0);
    const dragStartScrollTopRef = useRef(0);

    // ─── 坐标换算工具 ───────────────────────────────────────────────────────
    const getDimensions = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const panelW = canvas.offsetWidth;
      const panelH = MINIMAP_HEIGHT;
      const totalContentWidth = dates.length * colWidth;
      if (panelW <= 0 || totalContentWidth === 0 || totalContentHeight <= 0) return null;

      const contentAreaW = panelW - MINIMAP_SIDEBAR_W;
      return {
        panelW,
        panelH,
        contentAreaW,
        scaleX: contentAreaW / totalContentWidth,
        scaleY: panelH / totalContentHeight,
      };
    }, [dates, colWidth, totalContentHeight]);

    // ─── 绘制视窗矩形（命令式，绕过 React 渲染） ───────────────────────────
    const drawViewport = useCallback(() => {
      rafPendingRef.current = false;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dims = getDimensions();
      if (!dims) return;
      const { panelW, panelH, scaleX, scaleY } = dims;

      // 贴静态任务层
      if (offscreenRef.current) {
        ctx.drawImage(offscreenRef.current, 0, 0, panelW, panelH);
      } else {
        ctx.fillStyle = '#0f1117';
        ctx.fillRect(0, 0, panelW, panelH);
      }

      const vpLeft = vpLeftRef.current;
      const scrollTop = scrollTopRef.current;
      const viewportContentWidth = viewportContentWidthRef.current;
      const viewportHeight = viewportHeightRef.current;

      const vpX = MINIMAP_SIDEBAR_W + vpLeft * scaleX;
      const vpW = Math.max(4, viewportContentWidth * scaleX);
      const vpY = Math.max(0, scrollTop * scaleY);
      const vpH = Math.max(4, viewportHeight * scaleY);

      // 视口外四周遮罩
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      // sidebar 区域暗化
      ctx.fillRect(0, 0, MINIMAP_SIDEBAR_W, panelH);
      // 内容区四方遮罩（避免遮挡视窗矩形内部）
      if (vpX > MINIMAP_SIDEBAR_W) {
        ctx.fillRect(MINIMAP_SIDEBAR_W, 0, vpX - MINIMAP_SIDEBAR_W, panelH);
      }
      if (vpX + vpW < panelW) {
        ctx.fillRect(vpX + vpW, 0, panelW - vpX - vpW, panelH);
      }
      if (vpY > 0) {
        ctx.fillRect(vpX, 0, vpW, vpY);
      }
      if (vpY + vpH < panelH) {
        ctx.fillRect(vpX, vpY + vpH, vpW, panelH - vpY - vpH);
      }

      // 视窗矩形边框（高亮蓝紫色）
      ctx.strokeStyle = 'rgba(129,140,248,0.9)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        vpX + 0.75,
        vpY + 0.75,
        Math.max(0, vpW - 1.5),
        Math.max(0, vpH - 1.5)
      );
    }, [getDimensions]);

    // ─── 重建静态任务层（数据变化时执行，耗时操作隔离） ────────────────────
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const dims = getDimensions();
      if (!dims) return;
      const { panelW, panelH, contentAreaW, scaleX, scaleY } = dims;

      const dpr = window.devicePixelRatio || 1;

      // 同步主 Canvas 物理像素尺寸（会重置 ctx transform，后续 drawViewport 需重新 scale）
      canvas.width = panelW * dpr;
      canvas.height = panelH * dpr;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);

      // 创建离屏 Canvas
      const offscreen = document.createElement('canvas');
      offscreen.width = panelW * dpr;
      offscreen.height = panelH * dpr;
      const offCtx = offscreen.getContext('2d');
      if (!offCtx) return;
      offCtx.scale(dpr, dpr);

      // 背景
      offCtx.fillStyle = '#0f1117';
      offCtx.fillRect(0, 0, panelW, panelH);

      // 绘制任务行
      minimapRows.forEach(({ row, y }, i) => {
        const minY = y * scaleY;
        const minH = Math.max(1, row.rowHeight * scaleY);

        // 交替行背景
        offCtx.fillStyle =
          i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.06)';
        offCtx.fillRect(MINIMAP_SIDEBAR_W, minY, contentAreaW, minH);

        // 绘制任务条
        row.tasks.forEach(task => {
          if (!task.startDate) return;
          const dayOffset = getTaskStartOffsetDays(task.startDate, dates[0]);
          const duration = getTaskDuration(task);

          const tx = MINIMAP_SIDEBAR_W + dayOffset * colWidth * scaleX;
          const tw = Math.max(1.5, duration * colWidth * scaleX);
          const ty = minY + minH * 0.2;
          const th = Math.max(2, minH * 0.6);

          const project = projects.find(p => p.id === task.projectId);
          offCtx.fillStyle = project?.colorTheme ?? '#6366f1';
          offCtx.globalAlpha = 0.8;
          offCtx.fillRect(tx, ty, tw, th);
          offCtx.globalAlpha = 1;
        });
      });

      offscreenRef.current = offscreen;

      // 初次绘制视窗（ctx 已 scale，drawViewport 直接使用）
      drawViewport();
    }, [minimapRows, dates, colWidth, totalContentHeight, projects, getDimensions, drawViewport]);

    // ─── 命令式 Handle（供父组件直接调用，零 React 重渲染） ─────────────────
    useImperativeHandle(
      ref,
      () => ({
        updateViewport: (vpLeft: number, scrollTop: number) => {
          vpLeftRef.current = vpLeft;
          scrollTopRef.current = scrollTop;
          if (!rafPendingRef.current) {
            rafPendingRef.current = true;
            requestAnimationFrame(drawViewport);
          }
        },
        setViewportSize: (contentWidth: number, height: number) => {
          viewportContentWidthRef.current = contentWidth;
          viewportHeightRef.current = height;
          if (!rafPendingRef.current) {
            rafPendingRef.current = true;
            requestAnimationFrame(drawViewport);
          }
        },
      }),
      [drawViewport]
    );

    // ─── 鼠标交互 ────────────────────────────────────────────────────────────
    const handleMouseDown = useCallback(
      (e: React.MouseEvent) => {
        e.preventDefault();
        const rect = overlayRef.current?.getBoundingClientRect();
        if (!rect) return;

        const dims = getDimensions();
        if (!dims) return;
        const { scaleX, scaleY } = dims;

        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const vpLeft = vpLeftRef.current;
        const scrollTop = scrollTopRef.current;

        const vpX = MINIMAP_SIDEBAR_W + vpLeft * scaleX;
        const vpW = Math.max(4, viewportContentWidthRef.current * scaleX);
        const vpY = Math.max(0, scrollTop * scaleY);
        const vpH = Math.max(4, viewportHeightRef.current * scaleY);

        const isInVpRect =
          mouseX >= vpX &&
          mouseX <= vpX + vpW &&
          mouseY >= vpY &&
          mouseY <= vpY + vpH;

        if (isInVpRect) {
          // 拖拽视窗矩形
          isDraggingRef.current = true;
          dragStartMouseXRef.current = mouseX;
          dragStartMouseYRef.current = mouseY;
          dragStartVpLeftRef.current = vpLeft;
          dragStartScrollTopRef.current = scrollTop;
          onDragStart?.();
        } else if (mouseX > MINIMAP_SIDEBAR_W) {
          // 点击空白区：以点击点为中心跳转
          const targetContentX = (mouseX - MINIMAP_SIDEBAR_W) / scaleX;
          const targetScrollY = mouseY / scaleY;
          const newVpLeft = targetContentX - viewportContentWidthRef.current / 2;
          const newScrollTop = targetScrollY - viewportHeightRef.current / 2;
          onNavigate(Math.max(0, newVpLeft), Math.max(0, newScrollTop));
        }
      },
      [getDimensions, onNavigate, onDragStart]
    );

    // 拖拽最终位置缓存（mouseUp 时 commit）
    const lastDragVpLeftRef = useRef(0);
    const lastDragScrollTopRef = useRef(0);

    useEffect(() => {
      const handleMouseMove = (e: MouseEvent) => {
        if (!isDraggingRef.current || !overlayRef.current) return;
        const rect = overlayRef.current.getBoundingClientRect();
        const dims = getDimensions();
        if (!dims) return;
        const { scaleX, scaleY } = dims;

        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const deltaX = mouseX - dragStartMouseXRef.current;
        const deltaY = mouseY - dragStartMouseYRef.current;

        const newVpLeft = Math.max(0, dragStartVpLeftRef.current + deltaX / scaleX);
        const newScrollTop = Math.max(0, dragStartScrollTopRef.current + deltaY / scaleY);

        // 缓存最终位置供 mouseUp commit
        lastDragVpLeftRef.current = newVpLeft;
        lastDragScrollTopRef.current = newScrollTop;

        // 拖拽中走命令式路径，不触发 React 重渲染
        onNavigateLive(newVpLeft, newScrollTop);
      };

      const handleMouseUp = () => {
        if (isDraggingRef.current) {
          // commit 最终位置到 React state
          onNavigate(lastDragVpLeftRef.current, lastDragScrollTopRef.current);
          onDragEnd?.();
        }
        isDraggingRef.current = false;
      };

      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }, [getDimensions, onNavigateLive, onNavigate, onDragEnd]);

    // ─── 面板整体拖拽（标题栏触发，与 canvas 视窗导航拖拽互不干扰） ──────────
    // 位置真相源：live 阶段直改 DOM style，松手才回调父组件持久化
    const posRef = useRef<MinimapPosition>(resolvePosition(position));
    const isPanelDraggingRef = useRef(false);
    const panelDragStartRef = useRef({ mouseX: 0, mouseY: 0, right: 0, bottom: 0 });

    /** 位置直写 DOM（live 拖拽与钳制共用，零 React 重渲染） */
    const applyPanelPosition = useCallback((pos: MinimapPosition) => {
      posRef.current = pos;
      const panel = panelRef.current;
      if (!panel) return;
      panel.style.right = `${pos.right}px`;
      panel.style.bottom = `${pos.bottom}px`;
    }, []);

    // prop 回灌同步 + 挂载期钳制（持久化的旧位置可能超出当前容器）
    useEffect(() => {
      if (isPanelDraggingRef.current) return;
      const container = panelRef.current?.offsetParent;
      let next = resolvePosition(position);
      if (container instanceof HTMLElement) {
        next = clampPosition(next, container);
      }
      applyPanelPosition(next);
    }, [position, applyPanelPosition]);

    // 容器 resize 重钳制：只修视觉不回调持久化（缩放不算用户改动意图）
    useEffect(() => {
      const container = panelRef.current?.offsetParent;
      if (!(container instanceof HTMLElement)) return;
      const ro = new ResizeObserver(() => {
        if (isPanelDraggingRef.current) return;
        const clamped = clampPosition(posRef.current, container);
        const unchanged =
          clamped.right === posRef.current.right &&
          clamped.bottom === posRef.current.bottom;
        if (unchanged) return;
        applyPanelPosition(clamped);
      });
      ro.observe(container);
      return () => ro.disconnect();
    }, [applyPanelPosition]);

    /** 标题栏按下：冻结拖拽基准（鼠标起点 + 面板起始偏移） */
    const handleTitleBarMouseDown = useCallback((e: React.MouseEvent) => {
      e.preventDefault();
      isPanelDraggingRef.current = true;
      panelDragStartRef.current = {
        mouseX: e.clientX,
        mouseY: e.clientY,
        right: posRef.current.right,
        bottom: posRef.current.bottom,
      };
    }, []);

    useEffect(() => {
      const handlePanelMouseMove = (e: MouseEvent) => {
        if (!isPanelDraggingRef.current) return;
        const container = panelRef.current?.offsetParent;
        if (!(container instanceof HTMLElement)) return;
        const start = panelDragStartRef.current;
        // 右下锚坐标系：鼠标右移 = right 减小，下移 = bottom 减小
        const next = clampPosition(
          {
            right: start.right - (e.clientX - start.mouseX),
            bottom: start.bottom - (e.clientY - start.mouseY),
          },
          container,
        );
        applyPanelPosition(next);
      };

      const handlePanelMouseUp = () => {
        if (!isPanelDraggingRef.current) return;
        isPanelDraggingRef.current = false;
        const start = panelDragStartRef.current;
        const moved =
          posRef.current.right !== start.right ||
          posRef.current.bottom !== start.bottom;
        // 位置无变化不回调，避免 no-op 持久化写入
        if (moved) {
          onPositionChange(posRef.current);
        }
      };

      window.addEventListener('mousemove', handlePanelMouseMove);
      window.addEventListener('mouseup', handlePanelMouseUp);
      return () => {
        window.removeEventListener('mousemove', handlePanelMouseMove);
        window.removeEventListener('mouseup', handlePanelMouseUp);
      };
    }, [applyPanelPosition, onPositionChange]);

    return (
      <div
        ref={panelRef}
        className="absolute z-50 rounded-xl shadow-2xl overflow-hidden flex flex-col"
        style={{
          // 渲染取命令式真相源（重渲染不回跳）；live 拖拽直改 style
          right: posRef.current.right,
          bottom: posRef.current.bottom,
          width: MINIMAP_PANEL_WIDTH,
          height: MINIMAP_PANEL_HEIGHT,
          background: 'rgba(15,17,23,0.92)',
          border: '1px solid rgba(129,140,248,0.2)',
        }}
      >
        {/* 标题栏（按住可拖动整个面板） */}
        <div
          className="flex items-center justify-between px-3 shrink-0 cursor-move"
          style={{ height: 18 }}
          onMouseDown={handleTitleBarMouseDown}
        >
          <span className="text-[9px] text-white/30 font-semibold tracking-[0.25em] uppercase select-none">
            Minimap
          </span>
          <button
            className="text-white/30 hover:text-white/70 text-[13px] leading-none transition-colors"
            onClick={onClose}
            onMouseDown={e => e.stopPropagation()}
            aria-label="关闭小地图"
          >
            ×
          </button>
        </div>

        {/* Canvas 绘制区域 */}
        <div className="relative flex-1">
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full"
            style={{ display: 'block' }}
          />

          {/* 透明交互层 */}
          <div
            ref={overlayRef}
            className="absolute inset-0 cursor-crosshair"
            onMouseDown={handleMouseDown}
          />

          {/* Sidebar 区域标识（不响应交互） */}
          <div
            className="absolute top-0 left-0 bottom-0 flex items-center justify-center pointer-events-none"
            style={{
              width: MINIMAP_SIDEBAR_W,
              background: 'rgba(15,17,23,0.6)',
            }}
          >
            <span
              className="text-white/15 font-semibold select-none"
              style={{
                fontSize: 7,
                letterSpacing: '0.2em',
                writingMode: 'vertical-rl',
                textTransform: 'uppercase',
              }}
            >
              MAP
            </span>
          </div>
        </div>
      </div>
    );
  }
);

TimelineMinimap.displayName = 'TimelineMinimap';
