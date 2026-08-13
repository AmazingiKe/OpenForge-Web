/**
 * useRowDrag
 * 职责：行重排手势 → 输出新的 rowOrder 列表
 * 场景：AdFlowGantt 行标签区 mousedown 拖拽
 * 可替换性：基于 mouseY 与各行 bounding 计算插入位置，不依赖 HTML5 DnD
 */
import { useCallback, useEffect, useRef, useState, type RefObject, type MouseEvent as ReactMouseEvent } from 'react';

interface UseRowDragArgs {
  /** 容器（用来枚举各行元素，按 data-task-id 取） */
  containerRef: RefObject<HTMLElement>;
  /** mouseup 时触发：返回新的顺序 */
  onReorder: (draggedId: string, targetId: string, insertBefore: boolean) => void;
}

interface RowDragState {
  draggedId: string;
  targetId: string | null;
  insertBefore: boolean;
}

export function useRowDrag({ containerRef, onReorder }: UseRowDragArgs) {
  const [state, setState] = useState<RowDragState | null>(null);
  const stateRef = useRef<RowDragState | null>(null);
  stateRef.current = state;

  const argsRef = useRef({ containerRef, onReorder });
  argsRef.current = { containerRef, onReorder };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    const drag = stateRef.current;
    if (!drag) return;
    const container = argsRef.current.containerRef.current;
    if (!container) return;

    const rows = container.querySelectorAll<HTMLElement>('[data-task-id]');
    let targetId: string | null = null;
    let insertBefore = true;
    rows.forEach((row) => {
      const id = row.dataset.taskId;
      if (!id || id === drag.draggedId) return;
      const rect = row.getBoundingClientRect();
      if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
        targetId = id;
        insertBefore = e.clientY < rect.top + rect.height / 2;
      }
    });
    if (targetId !== drag.targetId || insertBefore !== drag.insertBefore) {
      setState({ ...drag, targetId, insertBefore });
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    const drag = stateRef.current;
    setState(null);
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
    if (!drag || !drag.targetId) return;
    argsRef.current.onReorder(drag.draggedId, drag.targetId, drag.insertBefore);
  }, [handleMouseMove]);

  const startDrag = useCallback(
    (taskId: string, e: ReactMouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setState({ draggedId: taskId, targetId: null, insertBefore: true });
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    },
    [handleMouseMove, handleMouseUp],
  );

  useEffect(() => {
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  return { startDrag, state };
}
