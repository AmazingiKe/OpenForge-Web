/**
 * useAdFlowAutoRefresh
 * 职责：多 tab / 长时间停留场景的轻量保活刷新
 * 场景：用户在多个浏览器 tab 操作 AdFlow，或离开 tab 后回来时拉最新数据
 * 可替换性：未来切换至 WebSocket / SSE 推送时，本 hook 整体下线
 *
 * 触发条件：
 *   - tab 重新可见（visibilitychange → visible）
 *   - 间隔轮询（默认 60s，仅 tab 可见时计数）
 *   - 网络重新上线（online 事件）
 *
 * 防抖策略：
 *   - 拖拽 / 弹窗打开时跳过（避免打断交互）
 *   - 上次刷新距今 < MIN_INTERVAL_MS 时跳过
 */
import { useEffect, useRef } from 'react';
import { useAdFlow } from '../AdFlowProvider';

const DEFAULT_INTERVAL_MS = 60_000;
const MIN_INTERVAL_MS = 5_000;

interface Options {
  intervalMs?: number;
  /** 返回 true 表示当前不宜刷新（例如有弹窗/拖拽进行中） */
  shouldSkip?: () => boolean;
}

export function useAdFlowAutoRefresh(options: Options = {}) {
  const { intervalMs = DEFAULT_INTERVAL_MS, shouldSkip } = options;
  const { refreshProjects, refreshCurrentProject, currentProjectId, isLoading } = useAdFlow();

  // 闭包稳定化
  const refsRef = useRef({ refreshProjects, refreshCurrentProject, currentProjectId, isLoading, shouldSkip });
  refsRef.current = { refreshProjects, refreshCurrentProject, currentProjectId, isLoading, shouldSkip };

  const lastRefreshRef = useRef<number>(Date.now());

  useEffect(() => {
    const tick = async () => {
      const { isLoading: loading, currentProjectId: pid, shouldSkip: skipFn } = refsRef.current;
      if (loading) return;
      if (document.hidden) return;
      if (skipFn?.()) return;
      const now = Date.now();
      if (now - lastRefreshRef.current < MIN_INTERVAL_MS) return;
      lastRefreshRef.current = now;
      try {
        await refsRef.current.refreshProjects();
        if (pid) {
          await refsRef.current.refreshCurrentProject();
        }
      } catch (err) {
        // 网络抖动等：静默忽略，下次 tick 再试
        console.warn('[AdFlow] 后台刷新失败', err);
      }
    };

    const onVisible = () => {
      if (!document.hidden) tick();
    };
    const onOnline = () => tick();

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    const timer = setInterval(tick, intervalMs);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      clearInterval(timer);
    };
  }, [intervalMs]);
}
