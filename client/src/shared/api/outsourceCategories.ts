import { OutsourceCategory } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

function mapOutsourceCategoryFromApi(data: any): OutsourceCategory {
  return {
    id: data.id,
    parentId: data.parent_id,
    isGroup: data.is_group,
    code: data.code,
    name: data.name,
    nameEn: data.name_en,
    shortName: data.short_name,
    materializedPath: data.materialized_path,
    depth: data.depth,
    sort: data.sort,
    color: data.color,
    note: data.note,
    isActive: data.is_active,
    isSystem: data.is_system,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

// materialized_path / depth 由后端基于 parent_id 自动计算, 前端不传
function mapOutsourceCategoryToApi(category: Partial<OutsourceCategory> & { name: string; code: string }): any {
  return {
    id: category.id,
    parent_id: category.parentId,
    is_group: category.isGroup,
    code: category.code,
    name: category.name,
    name_en: category.nameEn,
    short_name: category.shortName,
    sort: category.sort,
    color: category.color,
    note: category.note,
  };
}

export const outsourceCategoriesApi = {
  getAll(): Promise<OutsourceCategory[]> {
    return fetchJson<any[]>(`${BASE_API}/organization/outsource-categories`).then(data => data.map(mapOutsourceCategoryFromApi));
  },

  create(category: OutsourceCategory): Promise<OutsourceCategory> {
    return fetchJson<any>(`${BASE_API}/organization/outsource-categories`, {
      method: 'POST',
      body: JSON.stringify(mapOutsourceCategoryToApi(category)),
    }).then(mapOutsourceCategoryFromApi);
  },

  update(id: string, category: Partial<OutsourceCategory>): Promise<OutsourceCategory> {
    const apiData: any = {};
    if (category.parentId !== undefined) apiData.parent_id = category.parentId;
    if (category.isGroup !== undefined) apiData.is_group = category.isGroup;
    if (category.code !== undefined) apiData.code = category.code;
    if (category.name !== undefined) apiData.name = category.name;
    if (category.nameEn !== undefined) apiData.name_en = category.nameEn;
    if (category.shortName !== undefined) apiData.short_name = category.shortName;
    if (category.materializedPath !== undefined) apiData.materialized_path = category.materializedPath;
    if (category.depth !== undefined) apiData.depth = category.depth;
    if (category.sort !== undefined) apiData.sort = category.sort;
    if (category.color !== undefined) apiData.color = category.color;
    if (category.note !== undefined) apiData.note = category.note;

    return fetchJson<any>(`${BASE_API}/organization/outsource-categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    }).then(mapOutsourceCategoryFromApi);
  },

  delete(id: string): Promise<void> {
    return fetchJson(`${BASE_API}/organization/outsource-categories/${id}`, { method: 'DELETE' });
  },
};
