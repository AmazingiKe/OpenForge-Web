/**
 * 通用自动刷新 hook
 *
 * 职责 (机制): 统一抽象「focus / visibility / interval」三种触发策略, 调用 refetch
 * 场景: 列表/面板需要在窗口聚焦、tab 切回、或可见期间定时拉取最新数据
 * 可替换性 (策略):
 *   - 调用方决定开启哪些触发器 (onFocus / onVisible / intervalMs)
 *   - enabled=false 整体关闭, 用于「非当前 tab 不轮询」等场景
 *   - 防抖窗口避免短时间多次触发刷新
 *   - 失败由调用方 refetch 内部静默处理, 本 hook 不做错误展示
 */

import { useEffect, useRef } from 'react';

interface AutoRefreshOptions {
  onFocus?: boolean;
  onVisible?: boolean;
  intervalMs?: number;
  enabled?: boolean;
  // 防抖窗口: 同一窗口内多次触发只跑最后一次, 默认 1s
  debounceMs?: number;
}

export function useAutoRefresh(
  refetch: () => void | Promise<void>,
  options: AutoRefreshOptions = {},
): void {
  const {
    onFocus = false,
    onVisible = false,
    intervalMs,
    enabled = true,
    debounceMs = 1000,
  } = options;

  // 用 ref 持有最新 refetch, 防止 useEffect 重新订阅
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;

  useEffect(() => {
    if (!enabled) return;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const fire = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void refetchRef.current();
      }, debounceMs);
    };

    const onFocusHandler = () => {
      if (!onFocus) return;
      fire();
    };

    const onVisibilityHandler = () => {
      if (!onVisible) return;
      if (document.visibilityState !== 'visible') return;
      fire();
    };

    if (onFocus) {
      window.addEventListener('focus', onFocusHandler);
    }
    if (onVisible) {
      document.addEventListener('visibilitychange', onVisibilityHandler);
    }
    if (intervalMs && intervalMs > 0) {
      intervalId = setInterval(() => {
        // 不可见时跳过轮询, 节省后端
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
        void refetchRef.current();
      }, intervalMs);
    }

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      if (intervalId) clearInterval(intervalId);
      if (onFocus) window.removeEventListener('focus', onFocusHandler);
      if (onVisible) document.removeEventListener('visibilitychange', onVisibilityHandler);
    };
  }, [enabled, onFocus, onVisible, intervalMs, debounceMs]);
}
