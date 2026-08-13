/**
 * 职责: Salvage 扫描任务 REST API（DB Pull 架构）
 * 场景: useJobProgress hook 轮询 latest / 触发后 poll current；历史列表展示
 * 可替换性: 后端字段集对齐到前端类型；映射函数在此闭环
 */

import { salvageHttp } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";

// =========================================================================
// 状态机与领域类型（对齐后端 domain/scanjob.go）
// =========================================================================

export type ScanJobState =
  | "queued"
  | "running"
  | "done"
  | "partial"
  | "failed"
  | "dead"
  | "cancelled";

export type ScanJobTrigger = "manual" | "auto_loop" | "cron";

// =========================================================================
// 后端原始 schema（snake_case，仅本文件可见）
// =========================================================================

interface BackendScanJob {
  id: string;
  state: ScanJobState;
  triggered_by: ScanJobTrigger;
  triggered_by_user: string | null;

  progress_percent: number;
  units_done: number;
  units_total: number | null;
  unit_label: string;
  progress_current: string | null;
  progress_message: string | null;

  started_at: string;
  updated_at: string;
  finished_at: string | null;

  projects_seen: number;
  projects_new: number;
  projects_update: number;
  errors: number;
  partial_reason: string | null;
  error_message: string | null;

  payload: Record<string, unknown>;
}

// =========================================================================
// 前端类型（camelCase）
// =========================================================================

export interface ScanJob {
  id: string;
  state: ScanJobState;
  triggeredBy: ScanJobTrigger;
  triggeredByUser: string | null;

  progressPercent: number;
  unitsDone: number;
  unitsTotal: number | null;
  unitLabel: string;
  progressCurrent: string | null;
  progressMessage: string | null;

  startedAt: string;
  updatedAt: string;
  finishedAt: string | null;

  projectsSeen: number;
  projectsNew: number;
  projectsUpdate: number;
  errors: number;
  partialReason: string | null;
  errorMessage: string | null;

  payload: Record<string, unknown>;
}

export interface ScanJobListResponse {
  items: ScanJob[];
  total: number;
}

interface BackendListResponse {
  items: BackendScanJob[];
  total: number;
}

// =========================================================================
// 映射函数（snake → camel）
// =========================================================================

function mapScanJob(b: BackendScanJob): ScanJob {
  return {
    id: b.id,
    state: b.state,
    triggeredBy: b.triggered_by,
    triggeredByUser: b.triggered_by_user,
    progressPercent: b.progress_percent,
    unitsDone: b.units_done,
    unitsTotal: b.units_total,
    unitLabel: b.unit_label,
    progressCurrent: b.progress_current,
    progressMessage: b.progress_message,
    startedAt: b.started_at,
    updatedAt: b.updated_at,
    finishedAt: b.finished_at,
    projectsSeen: b.projects_seen,
    projectsNew: b.projects_new,
    projectsUpdate: b.projects_update,
    errors: b.errors,
    partialReason: b.partial_reason,
    errorMessage: b.error_message,
    payload: b.payload,
  };
}

// =========================================================================
// API
// =========================================================================

export const scanJobsApi = {
  /**
   * 拉最新一条任务（按 started_at DESC）；空表返回 null
   * 用于：空闲态展示"上次扫描"信息 + 扫描期间 1s 轮询拿进度
   */
  async getLatest(): Promise<ScanJob | null> {
    const res = await salvageHttp.get<BackendScanJob | undefined>(
      SALVAGE_ENDPOINTS.scanJobLatest(),
    );
    if (!res) {
      return null;
    }
    return mapScanJob(res);
  },

  /**
   * 拉当前 queued/running 任务（单例锁保证 ≤ 1）；无则 null
   * 用于：手动触发后立刻确认 job_id；按钮置灰判断
   */
  async getCurrent(): Promise<ScanJob | null> {
    const res = await salvageHttp.get<BackendScanJob | undefined>(
      SALVAGE_ENDPOINTS.scanJobCurrent(),
    );
    if (!res) {
      return null;
    }
    return mapScanJob(res);
  },

  /**
   * 历史任务列表（按 started_at DESC）
   * limit 默认 20，最大 200
   */
  async list(limit?: number, offset?: number): Promise<ScanJobListResponse> {
    const res = await salvageHttp.get<BackendListResponse>(
      SALVAGE_ENDPOINTS.scanJobs(),
      { query: { limit, offset } },
    );
    return {
      items: res.items.map(mapScanJob),
      total: res.total,
    };
  },
};
