// ForgeAsset 资产库 API（主后端 /api/v1/asset/*）
// 后端返回 snake_case，本文件做 camelCase 映射（映射函数私有，只导出 api 对象）

import { BASE_API, fetchJson } from './_http';
import type {
  AssetProject,
  AssetScanProjectSummary,
  AssetScanRoot,
  AssetTagGroup,
  AssetTagItem,
  ForgeAssetItem,
} from '@/shared/types/asset';

const ASSET_API = `${BASE_API}/asset`;

// ==================== 映射 ====================

function mapAssetFromApi(data: any): ForgeAssetItem {
  return {
    id: data.id,
    name: data.name,
    category: data.category,
    pipelineStep: data.pipeline_step,
    stepDetail: data.step_detail,
    projectCode: data.project_code,
    version: data.version ?? '',
    publishedAt: data.published_at ?? '',
    latestDir: data.latest_dir,
    thumbnail: data.thumbnail,
    formats: data.formats ?? [],
    tagIds: data.tag_ids ?? [],
  };
}

function mapProjectFromApi(data: any): AssetProject {
  return {
    id: data.id,
    code: data.code,
    name: data.name,
    rootPath: data.root_path,
    lastScannedAt: data.last_scanned_at,
    assetCount: data.asset_count,
  };
}

function mapScanRootFromApi(data: any): AssetScanRoot {
  return {
    id: data.id,
    path: data.path,
    isActive: data.is_active,
    note: data.note,
  };
}

function mapScanSummaryFromApi(data: any): AssetScanProjectSummary {
  return {
    projectCode: data.project_code,
    created: data.created,
    updated: data.updated,
    skipped: data.skipped,
    partial: data.partial,
    elapsedSec: data.elapsed_sec,
    errors: data.errors ?? [],
  };
}

// 后端标签是平铺两级（is_group 区分），前端组装成 组 → 标签 结构
function buildTagGroups(rows: any[]): AssetTagGroup[] {
  const groups: AssetTagGroup[] = [];
  for (const row of rows) {
    if (row.is_group && row.is_active) {
      groups.push({
        id: row.id,
        name: row.name,
        icon: row.icon ?? 'Tag',
        tags: [],
      });
    }
  }
  for (const row of rows) {
    if (row.is_group || !row.is_active) {
      continue;
    }
    const parent = groups.find(g => g.id === row.parent_id);
    if (parent) {
      const tag: AssetTagItem = {
        id: row.id,
        name: row.name,
        color: row.color,
      };
      parent.tags.push(tag);
    }
  }
  return groups;
}

// ==================== API ====================

export const assetApi = {
  /** 资产列表（可选过滤；不传 = 全量） */
  getAssets: async (params?: { category?: string; projectCode?: string }): Promise<ForgeAssetItem[]> => {
    const query = new URLSearchParams();
    if (params?.category) {
      query.set('category', params.category);
    }
    if (params?.projectCode) {
      query.set('project_code', params.projectCode);
    }
    let url = `${ASSET_API}/library`;
    const qs = query.toString();
    if (qs) {
      url = `${url}?${qs}`;
    }
    const data = await fetchJson<any[]>(url);
    return data.map(mapAssetFromApi);
  },

  /** 来源项目列表（登记表 + 资产计数） */
  getProjects: async (): Promise<AssetProject[]> => {
    const data = await fetchJson<any[]>(`${ASSET_API}/library/projects`);
    return data.map(mapProjectFromApi);
  },

  /** 改项目展示名 */
  updateProjectName: async (projectId: string, name: string): Promise<AssetProject> => {
    const data = await fetchJson<any>(`${ASSET_API}/library/projects/${projectId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    return mapProjectFromApi(data);
  },

  /** 标签组（已组装成 组 → 标签 两级，仅启用项） */
  getTagGroups: async (): Promise<AssetTagGroup[]> => {
    const data = await fetchJson<any[]>(`${ASSET_API}/tags`);
    return buildTagGroups(data);
  },

  /** 整体替换某资产的标签集合 */
  setAssetTags: async (assetId: string, tagIds: string[]): Promise<ForgeAssetItem> => {
    const data = await fetchJson<any>(`${ASSET_API}/library/${assetId}/tags`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tag_ids: tagIds }),
    });
    return mapAssetFromApi(data);
  },

  /** 触发扫描（rootPath 缺省 = 扫全部启用中的扫描根配置），返回逐项目摘要 */
  scan: async (params?: { rootPath?: string; budgetSec?: number }): Promise<AssetScanProjectSummary[]> => {
    const body: Record<string, unknown> = {};
    if (params?.rootPath) {
      body.root_path = params.rootPath;
    }
    if (params?.budgetSec) {
      body.budget_sec = params.budgetSec;
    }
    const data = await fetchJson<any>(`${ASSET_API}/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return (data.projects ?? []).map(mapScanSummaryFromApi);
  },

  /** 扫描根路径列表 */
  getScanRoots: async (): Promise<AssetScanRoot[]> => {
    const data = await fetchJson<any[]>(`${ASSET_API}/scan-roots`);
    return data.map(mapScanRootFromApi);
  },

  /** 登记扫描根路径 */
  createScanRoot: async (path: string, note?: string): Promise<AssetScanRoot> => {
    const data = await fetchJson<any>(`${ASSET_API}/scan-roots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, note: note ?? null }),
    });
    return mapScanRootFromApi(data);
  },

  /** 启用/停用扫描根 */
  updateScanRoot: async (rootId: string, patch: { isActive?: boolean; note?: string }): Promise<AssetScanRoot> => {
    const body: Record<string, unknown> = {};
    if (patch.isActive !== undefined) {
      body.is_active = patch.isActive;
    }
    if (patch.note !== undefined) {
      body.note = patch.note;
    }
    const data = await fetchJson<any>(`${ASSET_API}/scan-roots/${rootId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return mapScanRootFromApi(data);
  },

  /** 删除扫描根配置（已入库资产不受影响） */
  deleteScanRoot: async (rootId: string): Promise<void> => {
    await fetchJson<any>(`${ASSET_API}/scan-roots/${rootId}`, { method: 'DELETE' });
  },
};
