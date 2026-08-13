/**
 * 职责: 应用启动期拉一次 /config/liveness 并缓存（模块级单例）
 * 场景: useJobProgress 用 suspect 阈值判定"疑似挂起"；禁止前端硬编码 10s/25s
 * 可替换性: 缓存策略后续可换成 React Query；当前最小依赖单例就够
 */
import { useEffect, useState } from "react";
import {
  livenessConfigApi,
  LIVENESS_FALLBACK,
  type LivenessConfig,
} from "@/shared/api/salvage";

// 模块级缓存：同进程内只 fetch 一次（命中后所有组件共享）
let cached: LivenessConfig | null = null;
let inflight: Promise<LivenessConfig> | null = null;

async function loadOnce(): Promise<LivenessConfig> {
  if (cached) {
    return cached;
  }
  if (inflight) {
    return inflight;
  }
  inflight = livenessConfigApi.get()
    .then((cfg) => {
      cached = cfg;
      return cfg;
    })
    .catch((err) => {
      console.warn("[liveness] fetch failed, fallback to defaults", err);
      cached = LIVENESS_FALLBACK;
      return LIVENESS_FALLBACK;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/**
 * useLivenessConfig 启动期拉一次；拉取期间返回 fallback，命中后切换为真值
 * 永远返回非 null，便于消费方直接读字段
 */
export function useLivenessConfig(): LivenessConfig {
  const [cfg, setCfg] = useState<LivenessConfig>(cached ?? LIVENESS_FALLBACK);

  useEffect(() => {
    let cancelled = false;
    void loadOnce().then((v) => {
      if (!cancelled) {
        setCfg(v);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return cfg;
}
