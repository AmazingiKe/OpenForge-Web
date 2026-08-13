/**
 * 职责: 订阅 salvage_service SSE host-metrics 频道；维护当前快照 + 网络速率历史窗口
 * 场景: ProjectRadar 顶部 HostMetricsBanner 数据源
 * 可替换性: 仅依赖 salvageSse；如换协议（WS/GraphQL Sub）替换内部 effect 即可
 *
 * 设计要点:
 * - 单订阅长连接，组件级生命周期
 * - rxHistory/txHistory 滚动窗口（仅前端维持），用于 sparkline 平滑显示
 * - mock 初值仅用于首屏占位；首次真实数据到达即覆盖
 */
import { useEffect, useRef, useState } from 'react';
import {
  salvageSse,
  fetchLatestHostMetrics,
  type SalvageHostMetricsPayload,
} from '@/shared/api/salvage/sse';
import type { HostMetrics } from '@/features/salvage/components/radar/HostMetricsBanner';

const HISTORY_LENGTH = 30; // 滚动窗口长度（约 60s @ 2s/帧）

interface UseHostMetricsResult {
  metrics: HostMetrics;
  connected: boolean;
  /** 最近一次成功接收的时间；undefined = 从未收到 */
  lastReceivedAt: Date | undefined;
}

/**
 * 订阅 host-metrics SSE；返回最新快照 + 连接状态。
 *
 * @param fallback 首屏占位数据（避免组件 props 必填强约束）
 */
export function useHostMetrics(fallback: HostMetrics): UseHostMetricsResult {
  const [metrics, setMetrics] = useState<HostMetrics>(fallback);
  const [connected, setConnected] = useState(false);
  const [lastReceivedAt, setLastReceivedAt] = useState<Date | undefined>(undefined);

  // 历史窗口用 ref 维持，避免每帧 re-render 重置
  const rxHistoryRef = useRef<number[]>(fallback.network.rxHistory);
  const txHistoryRef = useRef<number[]>(fallback.network.txHistory);

  // 把 snake_case payload → camelCase HostMetrics（同时维护历史窗口）
  const applyPayload = (payload: SalvageHostMetricsPayload): void => {
    rxHistoryRef.current = appendBounded(rxHistoryRef.current, payload.network.rx_bps, HISTORY_LENGTH);
    txHistoryRef.current = appendBounded(txHistoryRef.current, payload.network.tx_bps, HISTORY_LENGTH);
    setMetrics({
      host: payload.host,
      cpu: {
        usagePercent: payload.cpu.usage_percent,
        temperatureC: payload.cpu.temperature_c ?? 0,
        cores: payload.cpu.cores,
        threads: payload.cpu.threads,
        model: payload.cpu.model,
      },
      memory: {
        totalBytes: payload.memory.total_bytes,
        freeBytes: payload.memory.free_bytes,
        zfsCacheBytes: payload.memory.zfs_cache_bytes,
        servicesBytes: payload.memory.services_bytes,
      },
      pool: {
        name: payload.pool.name,
        usedPercent: payload.pool.used_percent,
        freeBytes: payload.pool.free_bytes,
        totalBytes: payload.pool.total_bytes,
        diskCount: payload.pool.disk_count,
        online: payload.pool.online,
      },
      network: {
        iface: payload.network.iface,
        rxBps: payload.network.rx_bps,
        txBps: payload.network.tx_bps,
        linkUp: payload.network.link_up,
        rxHistory: rxHistoryRef.current,
        txHistory: txHistoryRef.current,
      },
    });
    setLastReceivedAt(new Date());
  };

  useEffect(() => {
    const abort = new AbortController();

    // 1) 首屏立即拉一次最新快照；SSE 同步建立长连接做增量更新
    fetchLatestHostMetrics(abort.signal)
      .then((payload) => {
        if (payload) {
          applyPayload(payload);
        }
      })
      .catch((err: unknown) => {
        if (!abort.signal.aborted) {
          console.warn('[useHostMetrics] initial fetch failed', err);
        }
      });

    // 2) SSE 订阅后续推送
    const unsubscribe = salvageSse.subscribeHostMetrics(
      applyPayload,
      (status) => setConnected(status === 'open'),
    );

    return (): void => {
      abort.abort();
      unsubscribe();
    };
    // 仅在 mount 时启动；fallback 只用作初值
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { metrics, connected, lastReceivedAt };
}

// appendBounded 追加新值并保持最大长度 N（FIFO）。
function appendBounded(arr: number[], value: number, max: number): number[] {
  const next = arr.length >= max ? arr.slice(arr.length - max + 1) : arr.slice();
  next.push(value);
  return next;
}
