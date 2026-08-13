import React, { useRef, useState } from 'react';
import type { TaskCategory } from '../types';

/** 行坐标缓存：container 内容坐标系下的 AABB，避免每次 mousemove getBoundingClientRect */
type RowMetric = { left: number; right: number; top: number; bottom: number };

/** 点击不该触发框选：拖动超过该阈值(px)才真正开始框选 */
const SELECTION_DRAG_THRESHOLD_PX = 4;

interface UseBoxSelectionParams {
  currentCategory: TaskCategory;
  /** 当前选中集合（框选起点快照用） */
  selectedTaskIds: Set<string>;
  /** 直接写入选中集合（即时视觉反馈，无 transition 延迟） */
  setSelectedTaskIds: (ids: Set<string>) => void;
  /** 与主组件单/全选共享的上次选中缓存，避免重复 setState */
  lastSelectedSetRef: React.MutableRefObject<Set<string>>;
}

/**
 * 框选交互机制：行坐标缓存 + AABB 碰撞 + rAF 性能优化 + Ctrl 取消
 * 职责：仅提供「能力」，选中集合由外层持有（机制/策略分离）
 */
export function useBoxSelection({
  currentCategory,
  selectedTaskIds,
  setSelectedTaskIds,
  lastSelectedSetRef,
}: UseBoxSelectionParams) {
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectionBox, setSelectionBox] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // 先进入 pending，只有拖动超过阈值才真正开始框选
  const pendingSelectionRef = useRef(false);
  const selectionStartRef = useRef<{ x: number; y: number } | null>(null);
  const latestPointerRef = useRef<{ x: number; y: number } | null>(null);
  const rafSelectRef = useRef<number | null>(null);

  // 框选起点时的选中集合 + Ctrl 键状态（支持 Ctrl 取消选择）
  const startSelectionIds = useRef<Set<string>>(new Set());
  const isCtrlKeyPressed = useRef<boolean>(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const rowMetricsRef = useRef<Map<string, RowMetric>>(new Map());
  const rafRecalcRef = useRef<number | null>(null);

  const recalcRowMetrics = () => {
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();

    const next = new Map<string, RowMetric>();
    rowRefs.current.forEach((row, id) => {
      const r = row.getBoundingClientRect();

      // 坐标统一转成：container 内容坐标系（包含 scrollTop/Left）
      const left = r.left - containerRect.left + container.scrollLeft;
      const right = r.right - containerRect.left + container.scrollLeft;
      const top = r.top - containerRect.top + container.scrollTop;
      const bottom = r.bottom - containerRect.top + container.scrollTop;

      next.set(id, { left, right, top, bottom });
    });

    rowMetricsRef.current = next;
  };

  const scheduleRecalcRowMetrics = () => {
    if (rafRecalcRef.current) return;
    rafRecalcRef.current = window.requestAnimationFrame(() => {
      rafRecalcRef.current = null;
      recalcRowMetrics();
    });
  };

  const clearSelectingState = () => {
    pendingSelectionRef.current = false;
    selectionStartRef.current = null;
    latestPointerRef.current = null;
    if (rafSelectRef.current) {
      cancelAnimationFrame(rafSelectRef.current);
      rafSelectRef.current = null;
    }
    setIsSelecting(false);
    setSelectionBox(null);
  };

  const beginSelecting = (startX: number, startY: number) => {
    // 始终保留当前选择，Ctrl 键的作用在 applySelectionFromPointer 中处理（添加 vs 删除）
    startSelectionIds.current = new Set(selectedTaskIds);
    setIsSelecting(true);
    setSelectionBox({ x1: startX, y1: startY, x2: startX, y2: startY });
    // Use rAF to avoid forced synchronous layout during selection start
    scheduleRecalcRowMetrics();
  };

  const applySelectionFromPointer = (currentX: number, currentY: number) => {
    const start = selectionStartRef.current;
    if (!start) return;

    const xMin = Math.min(start.x, currentX);
    const xMax = Math.max(start.x, currentX);
    const yMin = Math.min(start.y, currentY);
    const yMax = Math.max(start.y, currentY);

    setSelectionBox({ x1: start.x, y1: start.y, x2: currentX, y2: currentY });

    const hit = new Set<string>();
    rowMetricsRef.current.forEach((m, id) => {
      if (!(m.left > xMax || m.right < xMin || m.top > yMax || m.bottom < yMin)) {
        hit.add(id);
      }
    });

    let combined: Set<string>;
    if (isCtrlKeyPressed.current) {
      // Ctrl 键：从当前选择中移除框选到的项（取消选择）
      combined = new Set(startSelectionIds.current);
      hit.forEach((id) => combined.delete(id));
    } else {
      // 默认：累加选择
      combined = new Set(startSelectionIds.current);
      hit.forEach((id) => combined.add(id));
    }

    const last = lastSelectedSetRef.current;
    let same = last.size === combined.size;
    if (same) {
      for (const id of combined) {
        if (!last.has(id)) {
          same = false;
          break;
        }
      }
    }

    if (!same) {
      lastSelectedSetRef.current = combined;
      // Direct update for immediate visual feedback, no transition delay
      setSelectedTaskIds(combined);
    }
  };

  const scheduleApplySelection = () => {
    if (rafSelectRef.current) return;
    rafSelectRef.current = requestAnimationFrame(() => {
      rafSelectRef.current = null;
      const p = latestPointerRef.current;
      if (!p) return;
      applySelectionFromPointer(p.x, p.y);
    });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (
      e.button !== 0 ||
      currentCategory === 'Outsource' ||
      (e.target as HTMLElement).closest('button, input, select, textarea')
    )
      return;

    // Prevent native behaviors FIRST to avoid any layout shifts
    e.preventDefault();
    e.stopPropagation();

    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();

    const x = e.clientX - rect.left + container.scrollLeft;
    const y = e.clientY - rect.top + container.scrollTop;

    // 保存 Ctrl 键状态
    isCtrlKeyPressed.current = e.ctrlKey || e.metaKey;

    pendingSelectionRef.current = true;
    selectionStartRef.current = { x, y };
    latestPointerRef.current = { x, y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const container = containerRef.current;
    if (!container) return;

    if (!pendingSelectionRef.current && !isSelecting) return;

    // Prevent default during active selection to avoid any interference
    if (isSelecting || pendingSelectionRef.current) {
      e.preventDefault();
    }

    const rect = container.getBoundingClientRect();
    const currentX = e.clientX - rect.left + container.scrollLeft;
    const currentY = e.clientY - rect.top + container.scrollTop;

    latestPointerRef.current = { x: currentX, y: currentY };

    const start = selectionStartRef.current;
    if (!start) return;

    if (pendingSelectionRef.current && !isSelecting) {
      const dx = Math.abs(currentX - start.x);
      const dy = Math.abs(currentY - start.y);
      if (dx < SELECTION_DRAG_THRESHOLD_PX && dy < SELECTION_DRAG_THRESHOLD_PX) {
        return;
      }
      pendingSelectionRef.current = false;
      beginSelecting(start.x, start.y);
    }

    if (isSelecting) {
      scheduleApplySelection();
    }
  };

  const handleMouseUp = () => {
    if (pendingSelectionRef.current) {
      clearSelectingState();
      return;
    }
    if (isSelecting) {
      clearSelectingState();
    }
  };

  const handleScroll = (_e: React.UIEvent<HTMLDivElement>) => {
    // 框选时滚动，更新缓存坐标（不抖动：rAF）
    if (isSelecting) scheduleRecalcRowMetrics();
  };

  return {
    containerRef,
    rowRefs,
    isSelecting,
    selectionBox,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleScroll,
    scheduleRecalcRowMetrics,
  };
}
