/**
 * useGanttLayout
 * 职责：根据容器宽度与项目时间跨度计算甘特尺寸（dayWidth / rowHeight / months）
 * 场景：AdFlowGantt 渲染前置
 * 可替换性：返回值是纯派生，调用方无状态
 *
 * 关键设计：
 *   - 用 callback ref 而非 useRef + useEffect，确保挂载/卸载/条件渲染切换时
 *     ResizeObserver 都能 100% 跟上，避免「首次渲染 loading 占位 → 真实 div 后挂时
 *     useEffect 不再跑」导致容器尺寸卡在初始 0 的 bug
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { buildMonthSegments, parseIsoDate } from '../utils/dateMath';

interface GanttZoom {
  horizontal: number; // 时间轴日格宽缩放系数（1 = 自适应基准）
  vertical: number; // 行高缩放系数（1 = 自适应基准）
}

interface GanttLayoutArgs {
  projectStart: string;
  projectEnd: string;
  taskCount: number;
  labelWidth: number;
  zoom?: GanttZoom;
}

// 缩放系数缺省值：维持纯自适应旧行为（向下兼容）
const DEFAULT_ZOOM: GanttZoom = { horizontal: 1, vertical: 1 };

const MIN_DAY_WIDTH = 12;
// 无最大值上限：短项目时让日格自动撑满容器，避免右侧出现空白带
const MIN_ROW_HEIGHT = 24;
const MAX_ROW_HEIGHT = 40;

export function useGanttLayout(args: GanttLayoutArgs) {
  const { projectStart, projectEnd, taskCount, labelWidth, zoom = DEFAULT_ZOOM } = args;
  const { horizontal: hZoom, vertical: vZoom } = zoom;

  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });

  // ResizeObserver / window resize listener 句柄（用于切换元素时清理）
  const observerRef = useRef<ResizeObserver | null>(null);
  const currentElRef = useRef<HTMLElement | null>(null);
  const resizeListenerRef = useRef<(() => void) | null>(null);

  // 测量并写状态（带亚像素阈值，避免抖动）
  const measure = useCallback((el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    setContainerSize((prev) => {
      if (
        Math.abs(prev.width - rect.width) < 1 &&
        Math.abs(prev.height - rect.height) < 1
      ) {
        return prev;
      }
      return { width: rect.width, height: rect.height };
    });
  }, []);

  // callback ref：每次 DOM 元素挂载/卸载/切换都触发
  const containerRef = useCallback(
    (el: HTMLDivElement | null) => {
      // 卸载旧元素的观察
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      if (resizeListenerRef.current) {
        window.removeEventListener('resize', resizeListenerRef.current);
        resizeListenerRef.current = null;
      }

      currentElRef.current = el;
      if (!el) return;

      // 立即测一次（避免初始 0 引发短项目挤压）
      measure(el);

      // ResizeObserver：父链 reflow 时同步更新
      const observer = new ResizeObserver(() => measure(el));
      observer.observe(el);
      observerRef.current = observer;

      // 兜底：某些浏览器 Observer 触发滞后
      const winListener = () => measure(el);
      window.addEventListener('resize', winListener);
      resizeListenerRef.current = winListener;
    },
    [measure],
  );

  const layout = useMemo(() => {
    const viewStart = parseIsoDate(projectStart);
    const viewEnd = parseIsoDate(projectEnd);
    const months = buildMonthSegments(viewStart, viewEnd);
    const totalDays = months.reduce((sum, m) => sum + m.days, 0) || 1;

    // 行高：根据容器高度与任务数（含月/日两行表头）自适应得到基准，再叠乘纵向缩放
    const targetCount = Math.max(taskCount + 2, 5);
    const availableHeight = Math.max(containerSize.height, 200);
    const baseRowHeight = Math.max(
      MIN_ROW_HEIGHT,
      Math.min(MAX_ROW_HEIGHT, Math.floor(availableHeight / targetCount)),
    );
    // 缩放后仅保留下限（放大允许突破自适应上限），保证可读
    const rowHeight = Math.max(MIN_ROW_HEIGHT, Math.round(baseRowHeight * vZoom));

    // 列宽：撑满容器宽度得到基准；天数过多则下沉到 MIN_DAY_WIDTH 后允许横向滚动
    const availableWidth = Math.max(containerSize.width - labelWidth, 300);
    const calculatedDayWidth = Math.floor(availableWidth / totalDays);
    const baseDayWidth = Math.max(MIN_DAY_WIDTH, calculatedDayWidth);
    // 叠乘横向缩放：>1 放大（变稀疏）、<1 缩小，下限锁 MIN_DAY_WIDTH 保证可读
    const dayWidth = Math.max(MIN_DAY_WIDTH, Math.round(baseDayWidth * hZoom));

    return {
      viewStart,
      viewEnd,
      months,
      totalDays,
      dayWidth,
      rowHeight,
      labelWidth,
      gridWidth: totalDays * dayWidth,
    };
  }, [projectStart, projectEnd, taskCount, labelWidth, hZoom, vZoom, containerSize.width, containerSize.height]);

  return { layout, containerRef };
}
