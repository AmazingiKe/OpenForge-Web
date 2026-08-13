import React, { useEffect, useRef } from 'react';
import lottie from 'lottie-web';

/**
 * LottieAnimation 属性接口
 */
export interface LottieAnimationProps {
  /** 动画 JSON 文件路径 */
  path: string;
  /** 动画数据（与 path 二选一） */
  animationData?: any;
  /** 是否循环播放 */
  loop?: boolean;
  /** 是否自动播放 */
  autoplay?: boolean;
  /** 渲染器类型 */
  renderer?: 'svg' | 'canvas' | 'html';
  /** 宽度 */
  width?: string | number;
  /** 高度 */
  height?: string | number;
  /** 保持宽高比 */
  preserveAspectRatio?: string;
  /** 额外的 CSS 类名 */
  className?: string;
}

/**
 * LottieAnimation 组件
 *
 * 职责：渲染 Lottie JSON 动画
 * 场景：网页初始化加载、空状态、微交互动画
 * 可替换性：可替换为其他动画库组件
 */
export function LottieAnimation({
  path,
  animationData,
  loop = true,
  autoplay = true,
  renderer = 'svg',
  width = '100%',
  height = '100%',
  preserveAspectRatio = 'xMidYMid meet',
  className,
}: LottieAnimationProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<any>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // 销毁之前的动画实例
    if (animationRef.current) {
      animationRef.current.destroy();
    }

    // 创建新的动画实例
    animationRef.current = lottie.loadAnimation({
      container: containerRef.current,
      renderer,
      loop,
      autoplay,
      path,
      animationData,
      rendererSettings: {
        preserveAspectRatio,
      },
    });

    return () => {
      if (animationRef.current) {
        animationRef.current.destroy();
      }
    };
  }, [path, animationData, loop, autoplay, renderer, preserveAspectRatio]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ width, height }}
    />
  );
}
