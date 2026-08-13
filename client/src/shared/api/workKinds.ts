import { WorkKindCategory } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// =========================================================================
// Mappers
// =========================================================================

function mapWorkKindCategoryFromApi(data: any): WorkKindCategory {
  return {
    id: data.id,
    name: data.name,
    nameEn: data.name_en,
    shortName: data.short_name,
    code: data.code,
    parentId: data.parent_id,
    isGroup: data.is_group,
    materializedPath: data.materialized_path,
    depth: data.depth,
    sort: data.sort,
    requiresTimeSpan: data.requires_time_span,
    allowsTimeSpan: data.allows_time_span,
    requiresProject: data.requires_project,
    requiresAssignee: data.requires_assignee,
    isBillable: data.is_billable,
    detailTableCode: data.detail_table_code,
    note: data.note,
    color: data.color,
    icon: data.icon,
    defaultDurationDays: data.default_duration_days,
    isSystem: data.is_system,
    isActive: data.is_active,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapWorkKindCategoryToApi(kind: Partial<WorkKindCategory> & { id: string; name: string; code: string; materializedPath: string; depth: number }): any {
  return {
    id: kind.id,
    name: kind.name,
    name_en: kind.nameEn,
    short_name: kind.shortName,
    code: kind.code,
    parent_id: kind.parentId,
    is_group: kind.isGroup,
    materialized_path: kind.materializedPath,
    depth: kind.depth,
    sort: kind.sort,
    requires_time_span: kind.requiresTimeSpan,
    allows_time_span: kind.allowsTimeSpan,
    requires_project: kind.requiresProject,
    requires_assignee: kind.requiresAssignee,
    is_billable: kind.isBillable,
    detail_table_code: kind.detailTableCode,
    note: kind.note,
    color: kind.color,
    icon: kind.icon,
    default_duration_days: kind.defaultDurationDays,
    is_system: kind.isSystem,
    is_active: kind.isActive,
  };
}

// =========================================================================
// API 对象
// =========================================================================

export const workKindsApi = {
  /** 获取所有业务类型 */
  getAll: async (): Promise<WorkKindCategory[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/flow/work-kinds`);
    return data.map(mapWorkKindCategoryFromApi);
  },

  /** 创建业务类型 */
  create: async (kind: WorkKindCategory): Promise<WorkKindCategory> => {
    const data = await fetchJson<any>(`${BASE_API}/flow/work-kinds`, {
      method: 'POST',
      body: JSON.stringify(mapWorkKindCategoryToApi(kind)),
    });
    return mapWorkKindCategoryFromApi(data);
  },

  /** 批量创建业务类型 */
  batchCreate: async (kinds: WorkKindCategory[]): Promise<WorkKindCategory[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/flow/work-kinds/batch`, {
      method: 'POST',
      body: JSON.stringify(kinds.map(mapWorkKindCategoryToApi)),
    });
    return data.map(mapWorkKindCategoryFromApi);
  },

  /** 更新业务类型 */
  update: async (id: string, kind: Partial<WorkKindCategory>): Promise<WorkKindCategory> => {
    const apiData: any = {};
    if (kind.name !== undefined) apiData.name = kind.name;
    if (kind.nameEn !== undefined) apiData.name_en = kind.nameEn;
    if (kind.shortName !== undefined) apiData.short_name = kind.shortName;
    if (kind.code !== undefined) apiData.code = kind.code;
    if (kind.parentId !== undefined) apiData.parent_id = kind.parentId;
    if (kind.materializedPath !== undefined) apiData.materialized_path = kind.materializedPath;
    if (kind.depth !== undefined) apiData.depth = kind.depth;
    if (kind.sort !== undefined) apiData.sort = kind.sort;
    if (kind.requiresTimeSpan !== undefined) apiData.requires_time_span = kind.requiresTimeSpan;
    if (kind.allowsTimeSpan !== undefined) apiData.allows_time_span = kind.allowsTimeSpan;
    if (kind.requiresProject !== undefined) apiData.requires_project = kind.requiresProject;
    if (kind.requiresAssignee !== undefined) apiData.requires_assignee = kind.requiresAssignee;
    if (kind.isBillable !== undefined) apiData.is_billable = kind.isBillable;
    if (kind.detailTableCode !== undefined) apiData.detail_table_code = kind.detailTableCode;
    if (kind.note !== undefined) apiData.note = kind.note;
    if (kind.color !== undefined) apiData.color = kind.color;
    if (kind.isSystem !== undefined) apiData.is_system = kind.isSystem;
    if (kind.isActive !== undefined) apiData.is_active = kind.isActive;

    const data = await fetchJson<any>(`${BASE_API}/flow/work-kinds/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapWorkKindCategoryFromApi(data);
  },

  /** 删除业务类型 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/flow/work-kinds/${id}`, { method: 'DELETE' });
  },
};
