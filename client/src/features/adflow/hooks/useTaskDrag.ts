/**
 * useTaskDrag
 * 职责：任务条移动 / 两端缩放的鼠标手势 → 更新任务起止日
 * 场景：AdFlowGantt 任务条上挂 mousedown
 * 可替换性：依赖 dayWidth 与项目边界，不绑死具体甘特实现
 *
 * 关键设计：
 *   - 拖拽中走 optimisticPatch（仅本地更新 UI，避免每像素都打 API），mouseup 才 commit
 *   - commit 通过 onCommit 回调注入，外层接 Provider.updateTask + recordMutation
 */
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { addDays, parseIsoDate, toIsoDate } from '../utils/dateMath';
import type { AdFlowTask } from '@/shared/types/adflow';

export type TaskDragMode = 'move' | 'resize-left' | 'resize-right';

interface DragState {
  taskId: string;
  mode: TaskDragMode;
  startX: number;
  originalStart: string;
  originalEnd: string;
  // 实时累计偏移天数（用于乐观渲染）
  currentDayDelta: number;
  // 实时位移后的起止日（commit 时使用）
  liveStart: string;
  liveEnd: string;
}

interface UseTaskDragArgs {
  dayWidth: number;
  projectStart: string;
  projectEnd: string;
  tasks: AdFlowTask[];
  /** 拖拽中乐观更新某任务 */
  onOptimisticPatch: (taskId: string, patch: { startAt: string; endAt: string }) => void;
  /** mouseup 时落库 */
  onCommit: (
    taskId: string,
    next: { startAt: string; endAt: string },
    prev: { startAt: string; endAt: string },
  ) => void;
}

export function useTaskDrag(args: UseTaskDragArgs) {
  const { dayWidth, projectStart, projectEnd, tasks, onOptimisticPatch, onCommit } = args;

  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const stateRef = useRef<DragState | null>(null);

  // 把可变参数收进 ref，避免事件回调闭包过期
  const argsRef = useRef({ dayWidth, projectStart, projectEnd, tasks, onOptimisticPatch, onCommit });
  argsRef.current = { dayWidth, projectStart, projectEnd, tasks, onOptimisticPatch, onCommit };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    const drag = stateRef.current;
    if (!drag) return;
    const { dayWidth: dw, projectStart: ps, projectEnd: pe, onOptimisticPatch: patch } = argsRef.current;
    if (dw <= 0) return;

    const deltaX = e.clientX - drag.startX;
    const dayDelta = Math.round(deltaX / dw);
    if (dayDelta === drag.currentDayDelta) return;
    drag.currentDayDelta = dayDelta;

    const originalStart = parseIsoDate(drag.originalStart);
    const originalEnd = parseIsoDate(drag.originalEnd);
    const projStartD = parseIsoDate(ps);
    const projEndD = parseIsoDate(pe);

    if (drag.mode === 'move') {
      const duration =
        Math.round((originalEnd.getTime() - originalStart.getTime()) / 86400000) + 1;
      let newStart = addDays(originalStart, dayDelta);
      let newEnd = addDays(newStart, duration - 1);
      // 夹紧到项目边界
      if (newStart < projStartD) {
        newStart = projStartD;
        newEnd = addDays(newStart, duration - 1);
      }
      if (newEnd > projEndD) {
        newEnd = projEndD;
        newStart = addDays(newEnd, -(duration - 1));
      }
      drag.liveStart = toIsoDate(newStart);
      drag.liveEnd = toIsoDate(newEnd);
      patch(drag.taskId, { startAt: drag.liveStart, endAt: drag.liveEnd });
      return;
    }

    if (drag.mode === 'resize-left') {
      const newStart = addDays(originalStart, dayDelta);
      if (newStart >= projStartD && newStart < originalEnd) {
        drag.liveStart = toIsoDate(newStart);
        patch(drag.taskId, { startAt: drag.liveStart, endAt: drag.liveEnd });
      }
      return;
    }

    if (drag.mode === 'resize-right') {
      const newEnd = addDays(originalEnd, dayDelta);
      if (newEnd <= projEndD && newEnd >= originalStart) {
        drag.liveEnd = toIsoDate(newEnd);
        patch(drag.taskId, { startAt: drag.liveStart, endAt: drag.liveEnd });
      }
      return;
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    const drag = stateRef.current;
    stateRef.current = null;
    setDraggingTaskId(null);
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
    if (!drag) return;
    const { onCommit: commit } = argsRef.current;
    // 仅在确实有变化时提交
    if (drag.liveStart === drag.originalStart && drag.liveEnd === drag.originalEnd) {
      return;
    }
    commit(
      drag.taskId,
      { startAt: drag.liveStart, endAt: drag.liveEnd },
      { startAt: drag.originalStart, endAt: drag.originalEnd },
    );
  }, [handleMouseMove]);

  const startDrag = useCallback(
    (taskId: string, mode: TaskDragMode, e: ReactMouseEvent) => {
      const { tasks: ts } = argsRef.current;
      const task = ts.find((t) => t.id === taskId);
      if (!task) return;
      e.preventDefault();
      e.stopPropagation();
      const originalStart = task.startAt.slice(0, 10);
      const originalEnd = task.endAt.slice(0, 10);
      stateRef.current = {
        taskId,
        mode,
        startX: e.clientX,
        originalStart,
        originalEnd,
        currentDayDelta: 0,
        liveStart: originalStart,
        liveEnd: originalEnd,
      };
      setDraggingTaskId(taskId);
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

  return { startDrag, draggingTaskId };
}
