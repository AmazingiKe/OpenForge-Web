import React from 'react';
import { CssLoader, type CssLoaderSize } from './CssLoader';

/**
 * LoadingSpinner 尺寸类型
 */
export type LoadingSpinnerSize = CssLoaderSize;

/**
 * LoadingSpinner 属性接口
 */
export interface LoadingSpinnerProps {
  /** 尺寸 */
  size?: LoadingSpinnerSize;
  /** 颜色类名（保持兼容性，实际用 color） */
  colorClassName?: string;
  /** 颜色 */
  color?: string;
  /** 额外的 CSS 类名 */
  className?: string;
}

/**
 * LoadingSpinner 组件
 *
 * 职责：提供基础的旋转加载图标（现使用 CSS 双球摆动动画）
 * 场景：组件内 Suspense、中等区域加载
 * 可替换性：可替换为其他加载动画组件（如 Lottie）
 */
export function LoadingSpinner({
  size = 'md',
  colorClassName,
  color = '#3b82f6',
  className,
}: LoadingSpinnerProps) {
  // 保持向后兼容：如果传了 colorClassName，尝试从中提取颜色
  let finalColor = color;
  if (colorClassName?.includes('blue')) finalColor = '#3b82f6';
  if (colorClassName?.includes('gray')) finalColor = '#9ca3af';

  return <CssLoader size={size} color={finalColor} className={className} />;
}
