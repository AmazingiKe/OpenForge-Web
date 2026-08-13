/**
 * 职责: salvage_active_roots CRUD + primary 切换 API 客户端
 * 场景: SettingsPage 主活动根管理；雷达扫描默认从 enabled 根读取
 * 可替换性: 字段命名与后端 snake_case 对齐，不在此处做 case 转换
 */
import { salvageHttp } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";

export interface ActiveRoot {
  id: string;
  path: string;
  label?: string | null;
  enabled: boolean;
  include_children: boolean;
  last_seen_at?: string | null;
  created_at: string;
  updated_at: string;
  // 后端 agent 探针后续补齐，前端暂兜底
  online?: boolean;
  total_bytes?: number;
  free_bytes?: number;
  used_bytes?: number;
  latency_ms?: number;
  last_probed_at?: string | null;
}

export interface ListActiveRootsResponse {
  items: ActiveRoot[];
  primary_id?: string | null;
}

export interface PrimaryActiveRootResponse {
  primary_id: string | null;
  root: ActiveRoot | null;
}

export interface CreateActiveRootPayload {
  path: string;
  label?: string;
  enabled?: boolean;
  include_children?: boolean;
}

export interface UpdateActiveRootPayload {
  path?: string;
  label?: string;
  enabled?: boolean;
  include_children?: boolean;
}

export const activeRootsApi = {
  list(onlyEnabled = false): Promise<ListActiveRootsResponse> {
    return salvageHttp.get<ListActiveRootsResponse>(SALVAGE_ENDPOINTS.activeRoots(), {
      query: { only_enabled: onlyEnabled ? "true" : undefined },
    });
  },
  create(payload: CreateActiveRootPayload): Promise<ActiveRoot> {
    return salvageHttp.post<ActiveRoot>(SALVAGE_ENDPOINTS.activeRoots(), { body: payload });
  },
  update(id: string, payload: UpdateActiveRootPayload): Promise<ActiveRoot> {
    return salvageHttp.patch<ActiveRoot>(SALVAGE_ENDPOINTS.activeRoot(id), { body: payload });
  },
  remove(id: string): Promise<void> {
    return salvageHttp.delete<void>(SALVAGE_ENDPOINTS.activeRoot(id));
  },
  getPrimary(): Promise<PrimaryActiveRootResponse> {
    return salvageHttp.get<PrimaryActiveRootResponse>(SALVAGE_ENDPOINTS.activeRootPrimary());
  },
  setPrimary(id: string): Promise<{ primary_id: string }> {
    return salvageHttp.put<{ primary_id: string }>(SALVAGE_ENDPOINTS.activeRootPrimary(), {
      body: { id },
    });
  },
};
