/**
 * 职责: Salvage 判活派生阈值（heartbeat × 倍数）从后端拉取
 * 场景: 应用启动期拉一次缓存；useJobProgress 用 suspect 阈值判定"疑似挂起"
 * 可替换性: 后端公式变更只动 BackendLivenessConfig 与映射
 */

import { salvageHttp } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";

// 后端 schema
interface BackendLivenessConfig {
  heartbeat_sec: number;
  suspect_threshold_sec: number;
  mark_dead_threshold_sec: number;
  sweep_interval_sec: number;
}

// 前端类型
export interface LivenessConfig {
  heartbeatSec: number;
  suspectThresholdSec: number;
  markDeadThresholdSec: number;
  sweepIntervalSec: number;
}

// 默认值兜底（仅在 /config/liveness 拉取失败时使用；与后端 defaults 对齐）
// 业务代码应当走 useLivenessConfig 拿到真实值，禁止直接 import 此常量做判断
export const LIVENESS_FALLBACK: LivenessConfig = {
  heartbeatSec: 10,
  suspectThresholdSec: 25,
  markDeadThresholdSec: 60,
  sweepIntervalSec: 30,
};

export const livenessConfigApi = {
  async get(): Promise<LivenessConfig> {
    const res = await salvageHttp.get<BackendLivenessConfig>(
      SALVAGE_ENDPOINTS.configLiveness(),
    );
    return {
      heartbeatSec: res.heartbeat_sec,
      suspectThresholdSec: res.suspect_threshold_sec,
      markDeadThresholdSec: res.mark_dead_threshold_sec,
      sweepIntervalSec: res.sweep_interval_sec,
    };
  },
};
