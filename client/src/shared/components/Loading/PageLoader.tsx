import React from 'react';
import { LoadingSpinner, type LoadingSpinnerSize } from './LoadingSpinner';
import { LottieAnimation } from './LottieAnimation';

/**
 * PageLoader 模式类型
 */
export type PageLoaderMode = 'spinner' | 'lottie';

/**
 * PageLoader 属性接口
 */
export interface PageLoaderProps {
  /** 加载模式 */
  mode?: PageLoaderMode;
  /** 加载文本（不传则不显示） */
  text?: string;
  /** Spinner 尺寸（spinner 模式） */
  spinnerSize?: LoadingSpinnerSize;
  /** Lottie 动画路径（lottie 模式） */
  lottiePath?: string;
  /** Lottie 动画宽度（lottie 模式） */
  lottieWidth?: string | number;
  /** Lottie 动画高度（lottie 模式） */
  lottieHeight?: string | number;
  /** 背景色类名 */
  backgroundClassName?: string;
  /** 是否全屏（使用 h-screen） */
  fullScreen?: boolean;
  /** 额外的 CSS 类名 */
  className?: string;
}

/**
 * 默认的 Lottie 动画路径
 */
const DEFAULT_LOTTIE_PATH = '/animations/loading-animation-002.json';

/**
 * PageLoader 组件
 *
 * 职责：提供整页加载体验，支持 spinner 和 lottie 两种模式
 * 场景：路由懒加载、Flow 初始加载、数据初始化
 * 可替换性：可替换为其他动画实现
 */
export function PageLoader({
  mode = 'spinner',
  text,
  spinnerSize = 'xl',
  lottiePath = DEFAULT_LOTTIE_PATH,
  lottieWidth = '100%',
  lottieHeight = '100%',
  backgroundClassName = 'bg-white',
  fullScreen = true,
  className,
}: PageLoaderProps) {
  return (
    <div
      className={`flex items-center justify-center ${backgroundClassName} ${
        fullScreen ? 'h-screen' : 'h-full'
      } ${className || ''}`}
    >
      <div className="text-center w-full h-full flex items-center justify-center">
        {mode === 'lottie' ? (
          <div className="w-[60vh] h-[60vh] max-w-[60vw] max-h-[60vw] overflow-hidden flex items-center justify-center">
            <LottieAnimation
              path={lottiePath}
              loop={true}
              autoplay={true}
              width="100%"
              height="100%"
              preserveAspectRatio="xMidYMid meet"
              className="mx-auto"
            />
          </div>
        ) : (
          <LoadingSpinner size={spinnerSize} className="mx-auto mb-3" />
        )}
        {text && (
          <p className="text-sm text-gray-500 dark:text-gray-400">{text}</p>
        )}
      </div>
    </div>
  );
}
