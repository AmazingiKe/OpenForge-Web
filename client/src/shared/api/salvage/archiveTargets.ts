/**
 * 职责: salvage_archive_targets CRUD API 客户端（含软删 / 默认目标切换）
 * 场景: SettingsPage 归档目标管理；归档 lane 创建 job 选目标
 * 可替换性: 字段命名与后端 snake_case 对齐
 */
import { salvageHttp } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";

export interface ArchiveTarget {
  id: string;
  path: string;
  label?: string | null;
  enabled: boolean;
  include_children: boolean;
  is_default: boolean;
  last_seen_at?: string | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
  // 后端 agent 探针后续补齐，前端暂兜底
  online?: boolean;
  total_bytes?: number;
  free_bytes?: number;
  used_bytes?: number;
  latency_ms?: number;
  last_probed_at?: string | null;
  project_count?: number;
}

export interface ListArchiveTargetsResponse {
  items: ArchiveTarget[];
}

export interface CreateArchiveTargetPayload {
  path: string;
  label?: string;
  enabled?: boolean;
  include_children?: boolean;
  is_default?: boolean;
}

export interface UpdateArchiveTargetPayload {
  path?: string;
  label?: string;
  enabled?: boolean;
  include_children?: boolean;
  is_default?: boolean;
}

export const archiveTargetsApi = {
  list(onlyEnabled = false): Promise<ListArchiveTargetsResponse> {
    return salvageHttp.get<ListArchiveTargetsResponse>(SALVAGE_ENDPOINTS.archiveTargets(), {
      query: { only_enabled: onlyEnabled ? "true" : undefined },
    });
  },
  create(payload: CreateArchiveTargetPayload): Promise<ArchiveTarget> {
    return salvageHttp.post<ArchiveTarget>(SALVAGE_ENDPOINTS.archiveTargets(), { body: payload });
  },
  update(id: string, payload: UpdateArchiveTargetPayload): Promise<ArchiveTarget> {
    return salvageHttp.patch<ArchiveTarget>(SALVAGE_ENDPOINTS.archiveTarget(id), { body: payload });
  },
  remove(id: string): Promise<void> {
    return salvageHttp.delete<void>(SALVAGE_ENDPOINTS.archiveTarget(id));
  },
};
