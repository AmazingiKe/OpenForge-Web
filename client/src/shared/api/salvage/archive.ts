/**
 * 职责: Salvage Archive lane REST API（archive jobs / manifest）
 * 场景: ArchiveProvider 列出/创建/取消归档任务；JobDetail 拉 manifest
 * 可替换性: 后端 ArchiveJob → 前端 ArchiveJob 通过 mapJob 适配
 */

import type {
  ArchiveJob,
  JobBaseState,
  JobKind,
  JobPhase,
  JobProgress,
  JobStatus,
} from "@/shared/types/salvage";
import { salvageHttp } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";

// =========================================================================
// 后端原生 schema（统一表 SalvageJob 平铺 + payload.archive 三路径展开）
// 归档已并入 salvage_jobs：状态用 state×phase 正交轴，11 态 status 由前端按需重建
// =========================================================================

interface BackendArchiveJob {
  id: string;
  salvage_project_id?: string | null;
  // 统一状态机：state(8 态) + phase(工序) + kind(migrate/source_delete)
  state: JobBaseState;
  phase?: JobPhase | null;
  kind: JobKind | string;
  // payload.archive 三路径 + 标志（handler view 平铺）
  source_path: string;
  target_path: string | null;
  manifest_path: string | null;
  scan_passed: boolean | null;
  error_message?: string | null;
  // 多态进度契约列
  progress_percent: number;
  units_done: number;
  units_total?: number | null;
  unit_label: string;
  progress_current?: string | null;
  progress_message?: string | null;
  // LEFT JOIN salvage_projects 带出的只读展示字段
  project_name?: string | null;
  project_code?: string | null;
  created_by?: string | null;
  created_at: string;
  started_at: string;
  finished_at?: string | null;
  updated_at: string;
}

// deriveStatus 把统一 state×phase×kind 逆映射回 11 态展示 status（ADR-0016 映射表的逆）。
// 归档 status 已降级为纯展示概念；状态真源是 state+phase。
function deriveStatus(b: BackendArchiveJob): JobStatus {
  if (b.state === "queued") {
    return "pending";
  }
  if (b.state === "running") {
    if (b.phase === "locked") {
      return "locked";
    }
    if (b.phase === "scanning") {
      return "scanning";
    }
    if (b.phase === "migrating") {
      return "migrating";
    }
    if (b.phase === "verifying") {
      return "verifying";
    }
    if (b.phase === "source_deleting") {
      return "source_deleting";
    }
    return "scanning"; // running 无 phase 兜底
  }
  if (b.state === "done") {
    if (b.kind === "source_delete") {
      return "source_deleted";
    }
    return "archived";
  }
  if (b.state === "paused") {
    return "paused";
  }
  if (b.state === "cancelled") {
    return "cancelled";
  }
  // failed / partial / dead 统一展示为 failed
  return "failed";
}

interface BackendArchiveJobListResponse {
  items: BackendArchiveJob[];
  total: number;
}

export interface CreateArchiveJobRequest {
  salvage_project_id: string;
  source_path: string;
  /** 前端选定的归档根（可选）；最终 target_path 命名由后端唯一掌握 */
  target_root?: string | null;
  target_path?: string | null;
  created_by?: string | null;
}

export interface DeleteSourceRequest {
  confirm_name: string;
}

export interface ManifestEntry {
  rel_path: string;
  size: number;
  mtime: string;
  hash?: string;
}

export interface Manifest {
  job_id: string;
  source_path: string;
  target_path: string;
  hash_algorithm: string;
  total_bytes: number;
  generated_at: string;
  files: ManifestEntry[];
}

// =========================================================================
// 适配
// =========================================================================

/** 进度契约 1:1 直映射；可选字段补 null */
function mapProgress(b: BackendArchiveJob): JobProgress {
  return {
    progress_percent: b.progress_percent,
    units_done: b.units_done,
    units_total: b.units_total ?? null,
    unit_label: b.unit_label,
    progress_current: b.progress_current ?? null,
    progress_message: b.progress_message ?? null,
  };
}

function mapJob(b: BackendArchiveJob): ArchiveJob {
  // 项目展示字段优先用后端 JOIN 结果；缺失时回退 source_path 末段（孤儿 project 行被删等极端场景）
  const segs = b.source_path.replace(/[\\/]+$/, "").split(/[\\/]/);
  const fallbackName = segs[segs.length - 1] ?? "";
  const projectName = b.project_name ?? fallbackName;
  const projectCode = b.project_code ?? projectName;

  return {
    id: b.id,
    project_id: b.salvage_project_id ?? "",
    project_code: projectCode,
    project_name: projectName,
    source_path: b.source_path,
    target_path: b.target_path ?? "",
    manifest_path: b.manifest_path,
    status: deriveStatus(b),
    progress: mapProgress(b),
    scan_passed: Boolean(b.scan_passed),
    error: b.error_message ?? null,
    created_at: b.created_at,
    started_at: b.started_at,
    finished_at: b.finished_at ?? null,
    updated_at: b.updated_at,
  };
}

// =========================================================================
// 对外 API
// =========================================================================

export type ListArchiveJobsParams = {
  salvage_project_id?: string;
  state?: JobBaseState;
  limit?: number;
  offset?: number;
}

export interface ArchiveJobListResult {
  items: ArchiveJob[];
  total: number;
}

export const archiveApi = {
  async list(params?: ListArchiveJobsParams): Promise<ArchiveJobListResult> {
    const res = await salvageHttp.get<BackendArchiveJobListResponse>(
      SALVAGE_ENDPOINTS.archiveJobs(),
      { query: params },
    );
    return {
      items: res.items.map(mapJob),
      total: res.total,
    };
  },

  async get(jobId: string): Promise<ArchiveJob> {
    const res = await salvageHttp.get<BackendArchiveJob>(
      SALVAGE_ENDPOINTS.archiveJob(jobId),
    );
    return mapJob(res);
  },

  async create(input: CreateArchiveJobRequest): Promise<ArchiveJob> {
    const res = await salvageHttp.post<BackendArchiveJob>(
      SALVAGE_ENDPOINTS.archiveJobs(),
      { body: input },
    );
    return mapJob(res);
  },

  async cancel(jobId: string): Promise<void> {
    await salvageHttp.post<unknown>(SALVAGE_ENDPOINTS.archiveJobCancel(jobId));
  },

  async deleteSource(jobId: string, payload: DeleteSourceRequest): Promise<void> {
    await salvageHttp.post<unknown>(SALVAGE_ENDPOINTS.archiveJobDeleteSource(jobId), {
      body: payload,
    });
  },

  async getManifest(jobId: string): Promise<Manifest> {
    return salvageHttp.get<Manifest>(SALVAGE_ENDPOINTS.archiveJobManifest(jobId));
  },
};
