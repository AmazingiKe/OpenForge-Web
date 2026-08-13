/**
 * 职责: 系统级 API (版本/健康/build 信息)
 * 场景: useVersionCheck / About 页 / Releases 历史页
 * 可替换性: 字段映射集中在 mapVersionFromApi, 后端字段调整只动本文件
 */
import { fetchJson, BASE_API } from './_http';

// =========================================================================
// 类型
// =========================================================================

/** 后端 /system/version 返回 (snake_case) */
interface AppVersionApi {
  version: string;
  build_uuid: string;
  built_at: string;
  git_commit: string | null;
  released_at: string | null;
}

/** 前端使用 (camelCase) */
export interface AppVersionInfo {
  version: string;
  buildUuid: string;
  builtAt: string;
  gitCommit: string | null;
  releasedAt: string | null;
}

function mapVersionFromApi(raw: AppVersionApi): AppVersionInfo {
  return {
    version: raw.version,
    buildUuid: raw.build_uuid,
    builtAt: raw.built_at,
    gitCommit: raw.git_commit,
    releasedAt: raw.released_at,
  };
}

// =========================================================================
// API 对象
// =========================================================================

export const systemVersionApi = {
  /** 当前运行的后端版本 + 指纹 */
  current: async (): Promise<AppVersionInfo> => {
    const raw = await fetchJson<AppVersionApi>(`${BASE_API}/system/version`);
    return mapVersionFromApi(raw);
  },

  /** 历史版本列表 (按 released_at desc) */
  history: async (): Promise<AppVersionInfo[]> => {
    const raw = await fetchJson<AppVersionApi[]>(`${BASE_API}/system/versions`);
    return raw.map(mapVersionFromApi);
  },
};

// =========================================================================
// 系统级公用偏好 (system_preferences 表, 全局 key-value, 所有用户共享一份)
// 与个人偏好 account.ts 的 getPreference/upsertPreference 对仗（此为全局）
// Key 注册表: docs/backend/system/preference-keys.md
// =========================================================================

export interface SystemPreferenceItem {
  key: string;
  value: unknown;
}

export async function getSystemPreference(key: string): Promise<SystemPreferenceItem | null> {
  try {
    return await fetchJson<SystemPreferenceItem>(`${BASE_API}/system/preferences/${key}`);
  } catch (err: any) {
    if (err?.status === 404) return null;
    throw err;
  }
}

export async function upsertSystemPreference(key: string, value: unknown): Promise<SystemPreferenceItem> {
  return fetchJson<SystemPreferenceItem>(`${BASE_API}/system/preferences/${key}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value }),
  });
}
