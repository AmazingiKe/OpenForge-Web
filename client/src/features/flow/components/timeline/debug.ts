/**
 * Timeline 拖拽调试工具
 * 职责：调试开关与节流日志输出
 * 场景：开发时排查拖拽/平移问题，可通过 window.__TIMELINE_DRAG_DEBUG__ 或 localStorage 关闭
 */

/** 是否启用拖拽调试日志 */
export function isDragDebugEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as unknown as { __TIMELINE_DRAG_DEBUG__?: boolean }).__TIMELINE_DRAG_DEBUG__ === false)
    return false;
  if (window.localStorage.getItem('timelineDragDebug') === '0') return false;
  return true;
}

const THROTTLE_MS = 80;

/**
 * 判断当前是否应该 emit（外部调用方先用它做短路，避免每帧构建昂贵 payload）
 * 职责：把 throttle 决策提到 payload 构建之前，省掉 toISOString / 对象分配的浪费
 * 场景：mousemove 等 60+ fps 的高频路径
 */
export function shouldEmitDragDebug(
  lastTsRef: { current: number },
  force = false,
): boolean {
  if (force) return true;
  const now = performance.now();
  return now - lastTsRef.current >= THROTTLE_MS;
}

/** 节流输出拖拽调试信息；force 为 true 时忽略节流 */
export function emitDragDebug(
  stage: string,
  payload: Record<string, unknown>,
  force = false,
  lastTsRef: { current: number } = { current: 0 }
): void {
  const now = performance.now();
  if (!force && now - lastTsRef.current < THROTTLE_MS) return;
  lastTsRef.current = now;
  const logData = {
    stage,
    ts: Math.round(now),
    enabled: isDragDebugEnabled(),
    ...payload,
  };
  const jsonData = JSON.stringify(
    logData,
    (_, value) => (value instanceof Date ? value.toISOString() : value),
    2
  );
  // console.log('[TimelineDragDebug]', jsonData);
}
