/**
 * TimelineShelf 底部视图工具架(flow 适配层)
 * 职责：把 flow 时间线的横向 / 纵向缩放包装成 shared ZoomShelf 的 sliders
 * 场景：常驻于 Timeline 最底部，作为 scrollContainer 的兄弟节点
 * 可替换性：通用滑轨机制已下沉到 shared/ZoomShelf；本层仅注入 flow 的策略
 *           (ZOOM_LIMITS 区间 + 维度图标 + 设值回调)，对外接口保持不变
 */

import { memo } from 'react';
import { UnfoldHorizontal, UnfoldVertical } from 'lucide-react';
import { ZoomShelf, type ZoomSliderConfig } from '@/shared/components/ZoomShelf';
import { ZOOM_LIMITS } from './constants';

interface TimelineShelfProps {
  /** 横向(时间轴)当前缩放值 */
  zoomLevel: number;
  /** 纵向(行高)当前缩放值 */
  verticalZoom: number;
  /** 横向缩放设值回调 */
  onZoomHorizontal: (value: number) => void;
  /** 纵向缩放设值回调 */
  onZoomVertical: (value: number) => void;
}

export const TimelineShelf = memo<TimelineShelfProps>(({
  zoomLevel,
  verticalZoom,
  onZoomHorizontal,
  onZoomVertical,
}) => {
  const sliders: ZoomSliderConfig[] = [
    {
      label: '时间缩放',
      icon: <UnfoldHorizontal size={15} />,
      value: zoomLevel,
      min: ZOOM_LIMITS.horizontal.min,
      max: ZOOM_LIMITS.horizontal.max,
      step: ZOOM_LIMITS.horizontal.step,
      onChange: onZoomHorizontal,
    },
    {
      label: '行高缩放',
      icon: <UnfoldVertical size={15} />,
      value: verticalZoom,
      min: ZOOM_LIMITS.vertical.min,
      max: ZOOM_LIMITS.vertical.max,
      step: ZOOM_LIMITS.vertical.step,
      onChange: onZoomVertical,
    },
  ];

  return <ZoomShelf sliders={sliders} />;
});

TimelineShelf.displayName = 'TimelineShelf';
