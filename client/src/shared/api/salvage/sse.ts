/**
 * 职责: Salvage SSE 订阅封装（基于浏览器原生 EventSource）
 * 场景: Provider 订阅 lane 实时事件，组件无感知重连与解析
 * 可替换性: 若后端切 WebSocket / GraphQL Subscription，仅替换本文件
 */

import { SALVAGE_ENDPOINTS } from "./_endpoints";

// =========================================================================
// 事件载荷
// =========================================================================

export type SalvageLane = "radar" | "archive" | "scavenge" | "system";

export interface SalvageEvent {
  type: string;
  lane: SalvageLane;
  job_id: string;
  payload?: Record<string, unknown>;
  emitted_at: string;
}

export type SalvageEventHandler = (event: SalvageEvent) => void;
export type SalvageErrorHandler = (err: Event) => void;

/** 取消订阅句柄 */
export type Unsubscribe = () => void;

// =========================================================================
// 内部：通用订阅
// =========================================================================

function subscribe(
  url: string,
  onEvent: SalvageEventHandler,
  onError?: SalvageErrorHandler,
): Unsubscribe {
  // withCredentials 配合 same-origin Cookie；vite proxy 同域，生产 nginx 同 host
  const es = new EventSource(url, { withCredentials: true });

  const handleMessage = (ev: MessageEvent<string>): void => {
    const raw = ev.data;
    if (!raw) {
      return;
    }
    // 后端按 SSE 标准，data 是 JSON 字符串
    let parsed: SalvageEvent | null = null;
    try {
      parsed = JSON.parse(raw) as SalvageEvent;
    } catch (err) {
      // 解析失败把原始消息记录，便于排查脏帧；不要静默吞
      console.error("[salvage sse] invalid event payload", raw, err);
      return;
    }
    onEvent(parsed);
  };

  const handleError = (ev: Event): void => {
    // EventSource 会自动重连；仅暴露给业务做 UI 提示
    if (onError) {
      onError(ev);
    }
  };

  es.addEventListener("message", handleMessage);
  es.addEventListener("error", handleError);

  return (): void => {
    es.removeEventListener("message", handleMessage);
    es.removeEventListener("error", handleError);
    es.close();
  };
}

// =========================================================================
// 对外 API
// =========================================================================

export const salvageSse = {
  subscribeProjects(
    onEvent: SalvageEventHandler,
    onError?: SalvageErrorHandler,
  ): Unsubscribe {
    return subscribe(SALVAGE_ENDPOINTS.sseProjects(), onEvent, onError);
  },

  subscribeArchiveJob(
    jobId: string,
    onEvent: SalvageEventHandler,
    onError?: SalvageErrorHandler,
  ): Unsubscribe {
    return subscribe(SALVAGE_ENDPOINTS.sseArchive(jobId), onEvent, onError);
  },

  /** 仅 SALVAGE_SSE_ALLOW_ALL=true 后端才挂载，调试用 */
  subscribeAll(
    onEvent: SalvageEventHandler,
    onError?: SalvageErrorHandler,
  ): Unsubscribe {
    return subscribe(SALVAGE_ENDPOINTS.sseAll(), onEvent, onError);
  },

  /**
   * 订阅 TrueNAS 项目盘实时监控（每 2s 一次完整快照）。
   * ⚠️ 注意：后端 SSE 用具名 event（event: host_metrics），EventSource 必须监听对应 name 而非 "message"。
   *
   * @param onMetrics 收到一帧 metrics 时回调（已 JSON 解析）
   * @param onStatus  连接状态变化（open / error）；用于 UI 显示 connected 指示
   */
  subscribeHostMetrics(
    onMetrics: (m: SalvageHostMetricsPayload) => void,
    onStatus?: (status: "open" | "error") => void,
  ): Unsubscribe {
    const url = SALVAGE_ENDPOINTS.sseHostMetrics();
    const es = new EventSource(url, { withCredentials: true });

    const handleMetric = (ev: MessageEvent<string>): void => {
      try {
        const parsed = JSON.parse(ev.data) as SalvageEvent;
        if (parsed.payload) {
          onMetrics(parsed.payload as unknown as SalvageHostMetricsPayload);
        }
      } catch (err) {
        console.error("[salvage sse host-metrics] invalid payload", ev.data, err);
      }
    };
    const handleOpen = (): void => onStatus?.("open");
    const handleError = (): void => onStatus?.("error");

    es.addEventListener("host_metrics", handleMetric as EventListener);
    es.addEventListener("open", handleOpen);
    es.addEventListener("error", handleError);

    return (): void => {
      es.removeEventListener("host_metrics", handleMetric as EventListener);
      es.removeEventListener("open", handleOpen);
      es.removeEventListener("error", handleError);
      es.close();
    };
  },
};

/**
 * 一次性拉取最新 host metrics（用于首屏，避免等 SSE 下一帧）。
 * 后端尚未拿到首帧时返回 204 → 此函数返回 null。
 */
export async function fetchLatestHostMetrics(
  signal?: AbortSignal,
): Promise<SalvageHostMetricsPayload | null> {
  const res = await fetch(SALVAGE_ENDPOINTS.hostMetricsLatest(), {
    credentials: 'same-origin',
    signal,
  });
  if (res.status === 204) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`host-metrics/latest http ${res.status}`);
  }
  return (await res.json()) as SalvageHostMetricsPayload;
}

// =========================================================================
// HostMetrics 数据契约（与后端 internal/truenas/metrics.go 对齐 snake_case）
// =========================================================================

export interface SalvageHostMetricsPayload {
  host: string;
  version: string;
  timestamp: string;
  cpu: {
    usage_percent: number;
    cores: number;
    threads: number;
    model: string;
    temperature_c?: number | null;
  };
  memory: {
    total_bytes: number;
    free_bytes: number;
    zfs_cache_bytes: number;
    services_bytes: number;
  };
  pool: {
    name: string;
    used_percent: number;
    free_bytes: number;
    total_bytes: number;
    disk_count: number;
    online: boolean;
  };
  network: {
    iface: string;
    rx_bps: number;
    tx_bps: number;
    link_up: boolean;
    speed_mbps: number;
  };
}
