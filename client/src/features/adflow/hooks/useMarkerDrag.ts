/**
 * useMarkerDrag
 * 职责：日期标记棱形的横向拖拽 → 改写 markerDate；原地点击则视为「打开编辑」
 * 场景：AdFlowGantt 事件行棱形上挂 mousedown
 * 可替换性：依赖 dayWidth 与项目边界，不绑死具体甘特；commit / click 均回调注入
 *
 * 关键设计：
 *   - 拖拽中走 onOptimisticPatch（仅本地改 markerDate，避免每像素打 API），mouseup 才 commit
 *   - 位移未超阈值 → 判定为点击，回调 onClick（保留「点棱形开弹窗」旧交互）
 */
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { addDays, parseIsoDate, toIsoDate } from '../utils/dateMath';
import type { AdFlowMarker } from '@/shared/types/adflow';

// 判定「拖拽」而非「点击」的像素阈值
const DRAG_THRESHOLD_PX = 4;

interface MarkerDragState {
  markerId: string;
  startX: number;
  originalDate: string;
  // 实时累计偏移天数（乐观渲染用）
  currentDayDelta: number;
  // 实时位移后的日期（commit 时使用）
  liveDate: string;
  // 是否已越过阈值（越过即不再算点击）
  moved: boolean;
}

interface UseMarkerDragArgs {
  dayWidth: number;
  projectStart: string;
  projectEnd: string;
  markers: AdFlowMarker[];
  /** 拖拽中乐观更新某 marker 的日期 */
  onOptimisticPatch: (markerId: string, markerDate: string) => void;
  /** mouseup 且确有位移时落库 */
  onCommit: (markerId: string, nextDate: string, prevDate: string) => void;
  /** 原地点击（未越过阈值）→ 打开编辑 */
  onClick: (markerId: string) => void;
}

export function useMarkerDrag(args: UseMarkerDragArgs) {
  const [draggingMarkerId, setDraggingMarkerId] = useState<string | null>(null);
  const stateRef = useRef<MarkerDragState | null>(null);

  // 可变参数收进 ref，避免事件回调闭包过期
  const argsRef = useRef(args);
  argsRef.current = args;

  const handleMouseMove = useCallback((e: MouseEvent) => {
    const drag = stateRef.current;
    if (!drag) return;
    const { dayWidth: dw, projectStart: ps, projectEnd: pe, onOptimisticPatch: patch } = argsRef.current;
    if (dw <= 0) return;

    const deltaX = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(deltaX) < DRAG_THRESHOLD_PX) return;
    drag.moved = true;

    const dayDelta = Math.round(deltaX / dw);
    if (dayDelta === drag.currentDayDelta) return;
    drag.currentDayDelta = dayDelta;

    const projStartD = parseIsoDate(ps);
    const projEndD = parseIsoDate(pe);
    let newDate = addDays(parseIsoDate(drag.originalDate), dayDelta);
    // 夹紧到项目边界
    if (newDate < projStartD) newDate = projStartD;
    if (newDate > projEndD) newDate = projEndD;

    drag.liveDate = toIsoDate(newDate);
    patch(drag.markerId, drag.liveDate);
  }, []);

  const handleMouseUp = useCallback(() => {
    const drag = stateRef.current;
    stateRef.current = null;
    setDraggingMarkerId(null);
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
    if (!drag) return;
    const { onCommit: commit, onClick: click } = argsRef.current;
    // 未越阈值 → 点击：打开编辑
    if (!drag.moved) {
      click(drag.markerId);
      return;
    }
    // 越过阈值但日期未变（拖回原位）→ 不落库
    if (drag.liveDate === drag.originalDate) return;
    commit(drag.markerId, drag.liveDate, drag.originalDate);
  }, [handleMouseMove]);

  const startDrag = useCallback(
    (markerId: string, e: ReactMouseEvent) => {
      const { markers } = argsRef.current;
      const marker = markers.find((m) => m.id === markerId);
      if (!marker) return;
      e.preventDefault();
      e.stopPropagation();
      const originalDate = marker.markerDate.slice(0, 10);
      stateRef.current = {
        markerId,
        startX: e.clientX,
        originalDate,
        currentDayDelta: 0,
        liveDate: originalDate,
        moved: false,
      };
      setDraggingMarkerId(markerId);
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    },
    [handleMouseMove, handleMouseUp],
  );

  // 卸载兜底
  useEffect(() => {
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  return { startDrag, draggingMarkerId };
}
