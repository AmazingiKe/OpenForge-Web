/**
 * useGanttPan
 * 职责：在甘特滚动容器空白处按下拖拽 → 平移时间线（横向为主，纵向附带）
 * 场景：AdFlowGantt 滚动容器 onMouseDown
 * 可替换性：仅依赖容器 scrollLeft/scrollTop，不绑死甘特数据
 *
 * 关键设计：
 *   - 任务条 / 缩放手柄 / 标记 / 行手柄的 mousedown 均已 stopPropagation，
 *     故本手势只会在「空白区」触发，与既有拖拽零冲突
 *   - 超过位移阈值才进入平移态，避免吞掉空白处的单击
 *   - 监听挂 document，确保拖出容器仍跟手；mouseup 统一清理
 */
import { useCallback, useEffect, useRef, useState, type RefObject, type MouseEvent as ReactMouseEvent } from 'react';

// 进入平移态的最小位移（像素）——小于此值视为点击，不平移
const PAN_THRESHOLD_PX = 3;

interface UseGanttPanArgs {
  /** 滚动容器（直接读写 scrollLeft/scrollTop） */
  containerRef: RefObject<HTMLElement>;
}

interface PanOrigin {
  startX: number;
  startY: number;
  scrollLeft: number;
  scrollTop: number;
  active: boolean; // 是否已越过阈值进入平移
}

export function useGanttPan({ containerRef }: UseGanttPanArgs) {
  const [isPanning, setIsPanning] = useState(false);
  const originRef = useRef<PanOrigin | null>(null);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    const origin = originRef.current;
    const el = containerRef.current;
    if (!origin || !el) return;

    const dx = e.clientX - origin.startX;
    const dy = e.clientY - origin.startY;

    // 越过阈值才进入平移态（避免吞掉单击）
    if (!origin.active) {
      if (Math.abs(dx) < PAN_THRESHOLD_PX && Math.abs(dy) < PAN_THRESHOLD_PX) return;
      origin.active = true;
      setIsPanning(true);
    }

    el.scrollLeft = origin.scrollLeft - dx;
    el.scrollTop = origin.scrollTop - dy;
  }, [containerRef]);

  const handleMouseUp = useCallback(() => {
    originRef.current = null;
    setIsPanning(false);
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
  }, [handleMouseMove]);

  const onMouseDown = useCallback(
    (e: ReactMouseEvent) => {
      // 仅左键；空白区（其他手势已 stopPropagation，不会到这里）
      if (e.button !== 0) return;
      const el = containerRef.current;
      if (!el) return;
      originRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: el.scrollLeft,
        scrollTop: el.scrollTop,
        active: false,
      };
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    },
    [containerRef, handleMouseMove, handleMouseUp],
  );

  // 卸载兜底
  useEffect(() => {
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  return { onMouseDown, isPanning };
}
