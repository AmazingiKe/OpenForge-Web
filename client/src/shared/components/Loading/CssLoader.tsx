import React from 'react';

/**
 * CssLoader 尺寸类型
 */
export type CssLoaderSize = 'sm' | 'md' | 'lg' | 'xl';

/**
 * CssLoader 属性接口
 */
export interface CssLoaderProps {
  /** 尺寸 */
  size?: CssLoaderSize;
  /** 颜色 */
  color?: string;
  /** 额外的 CSS 类名 */
  className?: string;
}

/**
 * 尺寸映射配置
 */
const SIZE_MAP: Record<CssLoaderSize, string> = {
  sm: '10px',
  md: '15px',
  lg: '20px',
  xl: '25px',
};

/**
 * CssLoader 组件
 *
 * 职责：提供 CSS 双球摆动加载动画
 * 场景：按钮、表格、小组件内的加载状态
 * 可替换性：可替换为其他 CSS 或 SVG 动画
 */
export function CssLoader({
  size = 'md',
  color = '#000',
  className,
}: CssLoaderProps) {
  return (
    <div
      className={`loader ${className || ''}`}
      style={
        {
          '--s': SIZE_MAP[size],
          '--color': color,
        } as React.CSSProperties
      }
    />
  );
}

// CSS 动画样式
const css = `
.loader {
  --s: 15px;
  width: calc(var(--s)*2.33);
  aspect-ratio: 1;
  display: flex;
  justify-content: space-between;
  /* 启用硬件加速，改善抗锯齿 */
  transform: translateZ(0);
  will-change: transform;
}
.loader::before,
.loader::after {
  content: "";
  width: var(--s);
  /* 稍微柔化边缘，改善抗锯齿 */
  --_g: no-repeat radial-gradient(farthest-side,var(--color,#000) 90%,#0000 100%);
  background:
    var(--_g) top,
    var(--_g) bottom;
  background-size: 100% var(--s);
  transform-origin: 50% calc(100% - var(--s)/2);
  animation: l30 1s infinite;
  /* 启用硬件加速 */
  transform: translateZ(0);
  will-change: transform;
}
.loader::after {
  transform-origin: 50% calc(var(--s)/2);
}
@keyframes l30 {
   70%,100% {transform: rotate(-270deg) translateZ(0);}
}
`;

// 注入样式
if (typeof document !== 'undefined') {
  const styleId = 'css-loader-styles';
  if (!document.getElementById(styleId)) {
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = css;
    document.head.appendChild(style);
  }
}
