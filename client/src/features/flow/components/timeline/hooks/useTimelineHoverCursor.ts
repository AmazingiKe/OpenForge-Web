/**
 * 时间线 hover 游标：垂直参考线（吸附半日）+ 跟随鼠标的日期气泡
 * 职责：机制层——原生 mousemove + RAF 节流 + ref 直改 DOM，全程零 React 重渲
 * 场景：缩小到周/月档时刻度变粗，hover 仍能读出精确到上午/下午的日期
 * 可替换性：业务经 getFrameData 注入每帧所需状态（与 pan/minimap 的命令式模式同款）；
 *           互斥策略集中在 renderFrame 开头，调整只改此处
 */
import { useEffect } from 'react';
import { format } from 'date-fns';
import { slotLabel, type Slot } from '@/shared/time';
import {
  SIDEBAR_WIDTH,
  BUFFER_DAYS,
  WEEK_DAYS_CN,
  HOVER_BUBBLE_OFFSET_X,
  HOVER_BUBBLE_OFFSET_Y,
} from '../constants';

/** 每帧从业务侧拉取的状态子集（latestDataRef 结构兼容） */
export interface HoverCursorFrameData {
  colWidth: number;
  renderDragOffset: number;
  dates: Date[];
  isAddTimeMode: boolean;
  isSplitMode: boolean;
  isPanning: boolean;
  draggingTaskId: string | null;
  resizingTaskId: string | null;
  resizingLeftTaskId: string | null;
}

export interface TimelineHoverCursorParams {
  /** 滚动容器（监听 mousemove/mouseleave 的宿主） */
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  /** 竖线 DOM：渲染在平移层内（内容坐标，pan transform 自动带动） */
  lineRef: React.RefObject<HTMLDivElement | null>;
  /** 气泡 DOM：fixed 定位跟随鼠标（视口坐标） */
  bubbleRef: React.RefObject<HTMLDivElement | null>;
  /** 取每帧状态（必须引用稳定，内部读 latestDataRef） */
  getFrameData: () => HoverCursorFrameData;
}

export function useTimelineHoverCursor({
  scrollContainerRef,
  lineRef,
  bubbleRef,
  getFrameData,
}: TimelineHoverCursorParams): void {
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      return;
    }

    let rafId: number | null = null;
    let latestEvent: MouseEvent | null = null;

    const hideAll = () => {
      if (lineRef.current) {
        lineRef.current.style.display = 'none';
      }
      if (bubbleRef.current) {
        bubbleRef.current.style.display = 'none';
      }
    };

    const renderFrame = () => {
      rafId = null;
      const e = latestEvent;
      latestEvent = null;
      if (!e) {
        return;
      }
      const line = lineRef.current;
      const bubble = bubbleRef.current;
      if (!line || !bubble) {
        return;
      }
      const data = getFrameData();

      // 互斥：pan/拖拽/缩放/剪切期间全部隐藏（坐标系不稳定或已有专属指示）
      const isInteracting =
        data.isPanning ||
        data.draggingTaskId !== null ||
        data.resizingTaskId !== null ||
        data.resizingLeftTaskId !== null ||
        data.isSplitMode;
      if (isInteracting) {
        hideAll();
        return;
      }

      const rect = container.getBoundingClientRect();
      // 内容区横坐标（剔除左侧 sticky 信息列）
      const x = e.clientX - rect.left - SIDEBAR_WIDTH;
      if (x < 0) {
        hideAll();
        return;
      }

      const halfColWidth = data.colWidth / 2;
      // 与行点击/拖拽同一套坐标口径：内容坐标 = 屏幕坐标 - 平移层 transform
      const visualOffset = -(BUFFER_DAYS * data.colWidth) + data.renderDragOffset;
      const contentX = x - visualOffset;
      const halfDayIndex = Math.floor(contentX / halfColWidth);
      const dateIndex = Math.floor(halfDayIndex / 2);
      if (dateIndex < 0 || dateIndex >= data.dates.length) {
        hideAll();
        return;
      }

      // 竖线吸附半日边界；添加模式下 ghost 已是位置预览，竖线省略、气泡保留补足日期文字
      if (data.isAddTimeMode) {
        line.style.display = 'none';
      } else {
        line.style.display = 'block';
        line.style.left = `${halfDayIndex * halfColWidth}px`;
      }

      const date = data.dates[dateIndex];
      const halfDayLabel = slotLabel((halfDayIndex % 2) as Slot);
      bubble.textContent = `${format(date, 'M月d日')} ${WEEK_DAYS_CN[date.getDay()]} · ${halfDayLabel}`;
      bubble.style.display = 'block';
      bubble.style.left = `${e.clientX + HOVER_BUBBLE_OFFSET_X}px`;
      bubble.style.top = `${e.clientY + HOVER_BUBBLE_OFFSET_Y}px`;
    };

    const onMouseMove = (e: MouseEvent) => {
      latestEvent = e;
      if (rafId !== null) {
        return;
      }
      rafId = requestAnimationFrame(renderFrame);
    };

    const onMouseLeave = () => {
      latestEvent = null;
      hideAll();
    };

    container.addEventListener('mousemove', onMouseMove, { passive: true });
    container.addEventListener('mouseleave', onMouseLeave);
    return () => {
      container.removeEventListener('mousemove', onMouseMove);
      container.removeEventListener('mouseleave', onMouseLeave);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [scrollContainerRef, lineRef, bubbleRef, getFrameData]);
}
