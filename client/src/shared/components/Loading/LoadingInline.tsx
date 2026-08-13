import React from 'react';
import { LoadingSpinner } from './LoadingSpinner';

/**
 * LoadingInline 属性接口
 */
export interface LoadingInlineProps {
  /** 加载文本（可选） */
  text?: string;
  /** 图标与文本的间距 */
  gap?: 'sm' | 'md' | 'lg';
  /** 额外的 CSS 类名 */
  className?: string;
}

/**
 * 间距映射配置
 */
const GAP_MAP: Record<string, string> = {
  sm: 'gap-1',
  md: 'gap-2',
  lg: 'gap-3',
};

/**
 * LoadingInline 组件
 *
 * 职责：提供内联小加载，适合按钮、表格单元格等小空间
 * 场景：按钮加载状态、表格单元格加载、小图标位置
 * 可替换性：可替换为其他小尺寸加载动画
 */
export function LoadingInline({
  text,
  gap = 'sm',
  className,
}: LoadingInlineProps) {
  return (
    <span
      className={`inline-flex items-center ${GAP_MAP[gap]} ${className || ''}`}
    >
      <LoadingSpinner size="sm" colorClassName="text-current" />
      {text && <span className="text-sm">{text}</span>}
    </span>
  );
}
