import type { ProjectTypeCategory } from '@/shared/types/projectTypeCategories';
import { BASE_API, fetchJson } from './_http';

function mapProjectTypeCategoryFromApi(data: any): ProjectTypeCategory {
  return {
    id: data.id,
    code: data.code,
    name: data.name,
    nameEn: data.name_en,
    shortName: data.short_name,
    note: data.note,
    sort: data.sort,
    isActive: data.is_active,
    isSystem: data.is_system,
    color: data.color,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapProjectTypeCategoryToApi(category: Partial<ProjectTypeCategory> & { name: string }): any {
  return {
    id: category.id,
    code: category.code,
    name: category.name,
    name_en: category.nameEn,
    short_name: category.shortName,
    note: category.note,
    sort: category.sort,
    is_active: category.isActive,
    is_system: category.isSystem,
    color: category.color,
  };
}

export const projectTypeCategoriesApi = {
  getAll: async (): Promise<ProjectTypeCategory[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/flow/project-type-categories`);
    return data.map(mapProjectTypeCategoryFromApi);
  },

  create: async (category: ProjectTypeCategory): Promise<ProjectTypeCategory> => {
    const data = await fetchJson<any>(`${BASE_API}/flow/project-type-categories`, {
      method: 'POST',
      body: JSON.stringify(mapProjectTypeCategoryToApi(category)),
    });
    return mapProjectTypeCategoryFromApi(data);
  },

  update: async (id: string, category: Partial<ProjectTypeCategory>): Promise<ProjectTypeCategory> => {
    const apiData: any = {};
    if (category.code !== undefined) apiData.code = category.code;
    if (category.name !== undefined) apiData.name = category.name;
    if (category.nameEn !== undefined) apiData.name_en = category.nameEn;
    if (category.shortName !== undefined) apiData.short_name = category.shortName;
    if (category.note !== undefined) apiData.note = category.note;
    if (category.sort !== undefined) apiData.sort = category.sort;
    if (category.isActive !== undefined) apiData.is_active = category.isActive;
    if (category.isSystem !== undefined) apiData.is_system = category.isSystem;
    if (category.color !== undefined) apiData.color = category.color;

    const data = await fetchJson<any>(`${BASE_API}/flow/project-type-categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapProjectTypeCategoryFromApi(data);
  },

  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/flow/project-type-categories/${id}`, { method: 'DELETE' });
  },
};
