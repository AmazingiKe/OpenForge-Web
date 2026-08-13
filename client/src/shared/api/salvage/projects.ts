/**
 * 职责: Salvage Radar lane REST API（projects）
 * 场景: RadarProvider 拉取项目雷达快照
 * 可替换性: 适配层 mapBackendProject → ProjectEntry 在此文件内闭环；
 *           后端字段集对齐到前端类型后可直接删除映射函数
 */

import type {
  LiveStatus,
  ProjectEntry,
  SalvageStage,
} from "@/shared/types/salvage";
import { salvageHttp } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";

// =========================================================================
// 后端 OpenAPI 原生 schema（仅本文件可见，作为映射输入）
// =========================================================================

interface BackendProjectEntry {
  id: string;
  path: string;
  active_root: string;
  display_name: string;
  size_bytes: number;
  file_count: number;
  dir_count: number;
  size_complete: boolean;
  size_stop_reason?: string | null;
  latest_mtime: string | null;
  has_marker: boolean;
  live_status: LiveStatus;
  salvage_stage: SalvageStage;
  in_use_signals: unknown;
  last_scanned_at: string;
  last_action_at?: string | null;
  created_at: string;
  updated_at: string;
  is_locked?: boolean;
  lock_reason?: string | null;
}

interface BackendProjectListResponse {
  items: BackendProjectEntry[];
  total: number;
}

export interface ScanTriggerResponse {
  job_id: string;
  status: string;
}

// =========================================================================
// 适配：BackendProjectEntry → 现有 ProjectEntry
// =========================================================================

function toStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x));
  }
  return [];
}

function mapProject(b: BackendProjectEntry): ProjectEntry {
  return {
    id: b.id,
    code: b.display_name,
    name: b.display_name,
    path: b.path,
    active_root: b.active_root,
    size_bytes: b.size_bytes,
    file_count: b.file_count,
    dir_count: b.dir_count,
    size_complete: b.size_complete ?? true,
    size_stop_reason: b.size_stop_reason ?? null,
    latest_mtime: b.latest_mtime ?? b.last_scanned_at,
    has_marker: b.has_marker,
    live_status: b.live_status,
    in_use_signals: toStringArray(b.in_use_signals),
    salvage_stage: b.salvage_stage,
    last_action_at: b.last_action_at ?? null,
    last_scanned_at: b.last_scanned_at,
    is_locked: b.is_locked ?? false,
    lock_reason: b.lock_reason ?? null,
  };
}

// =========================================================================
// 对外 API
// =========================================================================

export type ListProjectsParams = {
  active_root?: string;
  live_status?: LiveStatus;
  salvage_stage?: SalvageStage;
  limit?: number;
  offset?: number;
}

export interface ProjectListResult {
  items: ProjectEntry[];
  total: number;
}

export const projectsApi = {
  async list(params?: ListProjectsParams): Promise<ProjectListResult> {
    const res = await salvageHttp.get<BackendProjectListResponse>(
      SALVAGE_ENDPOINTS.projects(),
      { query: params },
    );
    return {
      items: res.items.map(mapProject),
      total: res.total,
    };
  },

  async get(projectId: string): Promise<ProjectEntry> {
    const res = await salvageHttp.get<BackendProjectEntry>(
      SALVAGE_ENDPOINTS.project(projectId),
    );
    return mapProject(res);
  },

  async triggerScan(): Promise<ScanTriggerResponse> {
    return salvageHttp.post<ScanTriggerResponse>(SALVAGE_ENDPOINTS.projectsScan());
  },

  // 项目强制锁定（manual lane）：已锁后端返回 409；actor 经 X-Actor 头传递
  async lockProject(projectId: string, reason?: string, actor?: string): Promise<void> {
    await salvageHttp.post<void>(SALVAGE_ENDPOINTS.projectLock(projectId), {
      body: { reason: reason ?? "" },
      actor,
    });
  },

  // 解除项目手动锁（幂等）
  async unlockProject(projectId: string, actor?: string): Promise<void> {
    await salvageHttp.delete<void>(SALVAGE_ENDPOINTS.projectLock(projectId), {
      actor,
    });
  },

  /**
   * 删除活动项目（移入回收站）；confirm_name 必须与项目 code 一致。
   * 后端护栏：400 confirm_name_mismatch / 409 deep_scan_required·project_in_use·project_locked
   */
  async deleteProject(projectId: string, confirmName: string, actor?: string): Promise<void> {
    await salvageHttp.delete<unknown>(SALVAGE_ENDPOINTS.project(projectId), {
      body: { confirm_name: confirmName },
      actor,
    });
  },
};
