/**
 * 职责: Salvage 配置 KV 表 (salvage_settings) 的 list / get / patch
 * 场景: 设置页一次性渲染所有 KV；用户改值时 patch 单条
 * 可替换性: snake→camel 仅在 mapFromApi 一处
 */

import { salvageHttp } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";

// 后端 schema（与 internal/domain/Setting 对齐）
interface BackendSetting {
  key: string;
  value: unknown; // 任意 JSONB
  description?: string | null;
  updated_at: string;
  updated_by?: string | null;
}

// 前端类型
export interface SettingItem {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: string;
  updatedBy: string | null;
}

// 业务 key 常量（与后端 domain.SettingKey* 对齐，禁止字面量散落）
export const SETTING_KEYS = {
  STATUS_THRESHOLDS: "status_thresholds",
  ARCHIVE_RETENTION_DAYS: "archive_retention_days",
  SCAN_DEFAULT_MODE: "scan_default_mode",
  TOP_DIRS_SAMPLE_COUNT: "top_dirs_sample_count",
  PROTECT_BLOCKS_ARCHIVE: "protect_blocks_archive",
  SCAN_BUDGETS: "scan_budgets",
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

// 单条配置的 value 强类型（按 key 派发，前端表单层用）
export interface StatusThresholdsValue {
  active_days: number;
  idle_days: number;
}

// 扫描预算（与后端 domain.ScanBudgets 对齐）
export interface ScanBudgetsValue {
  composition_walk_budget_sec: number;
  composition_max_rpc: number;
  indexer_per_project_budget_sec: number;
}

function mapFromApi(raw: BackendSetting): SettingItem {
  return {
    key: raw.key,
    value: raw.value,
    description: raw.description ?? null,
    updatedAt: raw.updated_at,
    updatedBy: raw.updated_by ?? null,
  };
}

interface ListResponse {
  items: BackendSetting[];
  total: number;
}

export const settingsApi = {
  async list(): Promise<SettingItem[]> {
    const res = await salvageHttp.get<ListResponse>(SALVAGE_ENDPOINTS.settings());
    return (res.items ?? []).map(mapFromApi);
  },

  async get(key: string): Promise<SettingItem> {
    const res = await salvageHttp.get<BackendSetting>(SALVAGE_ENDPOINTS.setting(key));
    return mapFromApi(res);
  },

  // patch 任意 JSON value；actor 用于审计 updated_by
  async patch(key: string, value: unknown, actor: string): Promise<SettingItem> {
    const res = await salvageHttp.patch<BackendSetting>(SALVAGE_ENDPOINTS.setting(key), {
      query: { actor },
      body: { value },
    });
    return mapFromApi(res);
  },
};
