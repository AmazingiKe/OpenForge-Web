import type React from 'react';
import { useState, useRef, useCallback, useEffect } from 'react';
import { SELECTION_DRAG_THRESHOLD_PX } from '@/shared/selection/constants';
import { rectsIntersect, type Rect } from '@/shared/selection/rectsIntersect';

// 框选模式：替换 / 累加 / 减去
export type SelectionMode = 'replace' | 'append' | 'subtract';

// 命中目标：id + 矩形（与框选同一坐标系，本实现为 viewport）
export interface SelectionTarget {
  id: string;
  rect: Rect;
}

// 可视框矩形（viewport 坐标，供 fixed 渲染）
export interface SelectionBoxRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Point {
  x: number;
  y: number;
}

interface UseTimelineSelectionBoxProps {
  // 启动判定：返回 true 才接管为框选（timeline 注入「shift+左键 且 非任务条」）
  shouldStart: (e: React.MouseEvent) => boolean;
  // 命中目标提供者：返回当前可命中目标（viewport 矩形），框选开始时快照一次
  getTargets: () => SelectionTarget[];
  // 垂直命中容差：补偿行内边距盲区（让框碰到目标附近行槽即命中）
  verticalTolerance: number;
  // 命中变化回调：业务据此更新选区
  onSelectionChange: (ids: Set<string>, mode: SelectionMode) => void;
}

interface SelectionBoxApi {
  // 当前可视框（null 表示未在框选）
  selectionBox: SelectionBoxRect | null;
  // 容器 mousedown 时调用；返回 true 表示已接管为框选，调用方应据此 return
  onMouseDown: (e: React.MouseEvent, currentSelectedIds: Set<string>) => boolean;
}

/**
 * 时间线框选机制 hook
 * 职责：框选状态机（点击/拖拽阈值判定）+ window 级指针跟踪 + RAF 节流命中
 * 场景：时间线 shift+左键框选任务条；与 pan/drag 解耦、自管 window 监听（可拖出容器）
 * 可替换性：启动条件/命中目标/容差/回调全由调用方注入，hook 内零业务 if
 */
export function useTimelineSelectionBox({
  shouldStart,
  getTargets,
  verticalTolerance,
  onSelectionChange,
}: UseTimelineSelectionBoxProps): SelectionBoxApi {
  const [selectionBox, setSelectionBox] = useState<SelectionBoxRect | null>(null);

  // 策略 ref：每 render 刷新，使 window 监听只挂一次、却始终读到最新策略
  const propsRef = useRef({ shouldStart, getTargets, verticalTolerance, onSelectionChange });
  propsRef.current = { shouldStart, getTargets, verticalTolerance, onSelectionChange };

  // 框选状态机
  const pendingRef = useRef(false);                    // 已按下、未达拖拽阈值（潜在点击）
  const selectingRef = useRef(false);                  // 已进入框选
  const startRef = useRef<Point | null>(null);
  const latestRef = useRef<Point | null>(null);
  const modeRef = useRef<SelectionMode>('replace');
  const baseIdsRef = useRef<Set<string>>(new Set());   // append/subtract 的基线选区
  const targetsRef = useRef<SelectionTarget[]>([]);    // 框选开始时的命中目标快照
  const rafRef = useRef<number | null>(null);

  const applyFromLatest = useCallback(() => {
    const start = startRef.current;
    const p = latestRef.current;
    if (!start || !p) return;

    const box: Rect = {
      left: Math.min(start.x, p.x),
      top: Math.min(start.y, p.y),
      right: Math.max(start.x, p.x),
      bottom: Math.max(start.y, p.y),
    };
    setSelectionBox({ x1: start.x, y1: start.y, x2: p.x, y2: p.y });

    const tol = propsRef.current.verticalTolerance;
    const hit = new Set<string>();
    for (const t of targetsRef.current) {
      if (rectsIntersect(box, t.rect, tol)) hit.add(t.id);
    }

    let combined: Set<string>;
    if (modeRef.current === 'append') {
      combined = new Set(baseIdsRef.current);
      hit.forEach((id) => combined.add(id));
    } else if (modeRef.current === 'subtract') {
      combined = new Set(baseIdsRef.current);
      hit.forEach((id) => combined.delete(id));
    } else {
      combined = hit;
    }
    propsRef.current.onSelectionChange(combined, modeRef.current);
  }, []);

  const scheduleApply = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      applyFromLatest();
    });
  }, [applyFromLatest]);

  // window 监听只挂一次：框选可拖出容器仍持续跟踪
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!pendingRef.current && !selectingRef.current) return;
      const start = startRef.current;
      if (!start) return;

      const p: Point = { x: e.clientX, y: e.clientY };
      latestRef.current = p;

      // 阈值：未达则保持 pending（视为潜在点击，不启动框选）
      if (pendingRef.current && !selectingRef.current) {
        const dx = Math.abs(p.x - start.x);
        const dy = Math.abs(p.y - start.y);
        if (dx < SELECTION_DRAG_THRESHOLD_PX && dy < SELECTION_DRAG_THRESHOLD_PX) return;
        pendingRef.current = false;
        selectingRef.current = true;
        targetsRef.current = propsRef.current.getTargets(); // 框选开始一次性快照
      }

      if (selectingRef.current) scheduleApply();
    };

    const handleUp = () => {
      const wasSelecting = selectingRef.current;
      pendingRef.current = false;
      selectingRef.current = false;
      startRef.current = null;
      latestRef.current = null;
      targetsRef.current = [];
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (wasSelecting) setSelectionBox(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [scheduleApply]);

  const onMouseDown = useCallback((e: React.MouseEvent, currentSelectedIds: Set<string>): boolean => {
    if (!propsRef.current.shouldStart(e)) return false;
    e.preventDefault();
    const p: Point = { x: e.clientX, y: e.clientY };
    startRef.current = p;
    latestRef.current = p;
    pendingRef.current = true;
    selectingRef.current = false;
    baseIdsRef.current = new Set(currentSelectedIds);
    // ctrl/meta 累加到既有选区，否则替换
    if (e.ctrlKey || e.metaKey) {
      modeRef.current = 'append';
    } else {
      modeRef.current = 'replace';
    }
    return true;
  }, []);

  return { selectionBox, onMouseDown };
}
