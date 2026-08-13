import {
  BasicCategory,
  RoleAuthority,
  CareerLevelCategory,
  DepartmentCategory,
} from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// =========================================================================
// Mappers
// =========================================================================

function mapBasicCategoryFromApi(data: any): BasicCategory {
  return {
    id: data.id,
    domain: data.domain as BasicCategory['domain'],
    code: data.code,
    name: data.name,
    nameEn: data.name_en,
    shortName: data.short_name,
    note: data.note,
    sort: data.sort,
    isActive: data.is_active,
    color: data.color,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapBasicCategoryToApi(category: Partial<BasicCategory> & { name: string }): any {
  return {
    id: category.id,
    domain: category.domain,
    code: category.code,
    name: category.name,
    name_en: category.nameEn,
    short_name: category.shortName,
    note: category.note,
    sort: category.sort,
    is_active: category.isActive,
    color: category.color,
  };
}

function mapRoleAuthorityFromApi(data: any): RoleAuthority {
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
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapRoleAuthorityToApi(authority: Partial<RoleAuthority> & { name: string }): any {
  return {
    id: authority.id,
    code: authority.code,
    name: authority.name,
    name_en: authority.nameEn,
    short_name: authority.shortName,
    note: authority.note,
    sort: authority.sort,
    is_active: authority.isActive,
    is_system: authority.isSystem,
  };
}

function mapCareerLevelCategoryFromApi(data: any): CareerLevelCategory {
  return {
    id: data.id,
    code: data.code,
    name: data.name,
    nameEn: data.name_en,
    shortName: data.short_name,
    note: data.note,
    sort: data.sort,
    isActive: data.is_active,
    color: data.color,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapCareerLevelCategoryToApi(level: Partial<CareerLevelCategory> & { name: string }): any {
  return {
    id: level.id,
    code: level.code,
    name: level.name,
    name_en: level.nameEn,
    short_name: level.shortName,
    note: level.note,
    sort: level.sort,
    is_active: level.isActive,
    color: level.color,
  };
}

function mapDepartmentCategoryFromApi(data: any): DepartmentCategory {
  return {
    id: data.id,
    parentId: data.parent_id,
    isGroup: data.is_group ?? false,
    code: data.code,
    nameCn: data.name_cn,
    nameEn: data.name_en,
    shortEn: data.short_en,
    pinyin: data.pinyin,
    color: data.color,
    sort: data.sort,
    isActive: data.is_active,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapDepartmentCategoryToApi(department: Partial<DepartmentCategory> & { code: string; nameCn: string; nameEn: string }): any {
  return {
    id: department.id,
    parent_id: department.parentId,
    is_group: department.isGroup,
    code: department.code,
    name_cn: department.nameCn,
    name_en: department.nameEn,
    short_en: department.shortEn,
    pinyin: department.pinyin,
    color: department.color,
    sort: department.sort,
    is_active: department.isActive,
  };
}

// =========================================================================
// API 对象
// =========================================================================

export const basicCategoriesApi = {
  /** 获取基础分类（可按 domain 过滤） */
  getAll: async (categoryType?: string): Promise<BasicCategory[]> => {
    const url = categoryType
      ? `${BASE_API}/system/categories?domain=${categoryType}`
      : `${BASE_API}/system/categories`;
    const data = await fetchJson<any[]>(url);
    return data.map(mapBasicCategoryFromApi);
  },

  /** 创建基础分类 */
  create: async (category: BasicCategory): Promise<BasicCategory> => {
    const data = await fetchJson<any>(`${BASE_API}/system/categories`, {
      method: 'POST',
      body: JSON.stringify(mapBasicCategoryToApi(category)),
    });
    return mapBasicCategoryFromApi(data);
  },

  /** 更新基础分类 */
  update: async (id: string, category: Partial<BasicCategory>): Promise<BasicCategory> => {
    const apiData: any = {};
    if (category.code !== undefined) apiData.code = category.code;
    if (category.name !== undefined) apiData.name = category.name;
    if (category.nameEn !== undefined) apiData.name_en = category.nameEn;
    if (category.shortName !== undefined) apiData.short_name = category.shortName;
    if (category.note !== undefined) apiData.note = category.note;
    if (category.sort !== undefined) apiData.sort = category.sort;
    if (category.isActive !== undefined) apiData.is_active = category.isActive;
    if (category.color !== undefined) apiData.color = category.color;

    const data = await fetchJson<any>(`${BASE_API}/system/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapBasicCategoryFromApi(data);
  },

  /** 删除基础分类 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/system/categories/${id}`, { method: 'DELETE' });
  },
};

export const rolesApi = {
  /** 获取角色权限列表 */
  getAll: async (): Promise<RoleAuthority[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/system/roles`);
    return data.map(mapRoleAuthorityFromApi);
  },

  /** 创建角色权限 */
  create: async (authority: RoleAuthority): Promise<RoleAuthority> => {
    const data = await fetchJson<any>(`${BASE_API}/system/roles`, {
      method: 'POST',
      body: JSON.stringify(mapRoleAuthorityToApi(authority)),
    });
    return mapRoleAuthorityFromApi(data);
  },

  /** 更新角色权限 (code / is_system 创建后不可变, 后端 schema 已剥离) */
  update: async (id: string, authority: Partial<RoleAuthority>): Promise<RoleAuthority> => {
    const apiData: any = {};
    if (authority.name !== undefined) apiData.name = authority.name;
    if (authority.nameEn !== undefined) apiData.name_en = authority.nameEn;
    if (authority.shortName !== undefined) apiData.short_name = authority.shortName;
    if (authority.note !== undefined) apiData.note = authority.note;
    if (authority.sort !== undefined) apiData.sort = authority.sort;
    if (authority.isActive !== undefined) apiData.is_active = authority.isActive;

    const data = await fetchJson<any>(`${BASE_API}/system/roles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapRoleAuthorityFromApi(data);
  },

  /** 删除角色权限 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/system/roles/${id}`, { method: 'DELETE' });
  },
};

export const careerLevelsApi = {
  /** 获取职级列表 */
  getAll: async (): Promise<CareerLevelCategory[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/system/career-levels`);
    return data.map(mapCareerLevelCategoryFromApi);
  },

  /** 创建职级 */
  create: async (level: CareerLevelCategory): Promise<CareerLevelCategory> => {
    const data = await fetchJson<any>(`${BASE_API}/system/career-levels`, {
      method: 'POST',
      body: JSON.stringify(mapCareerLevelCategoryToApi(level)),
    });
    return mapCareerLevelCategoryFromApi(data);
  },

  /** 更新职级 */
  update: async (id: string, level: Partial<CareerLevelCategory>): Promise<CareerLevelCategory> => {
    const apiData: any = {};
    if (level.code !== undefined) apiData.code = level.code;
    if (level.name !== undefined) apiData.name = level.name;
    if (level.nameEn !== undefined) apiData.name_en = level.nameEn;
    if (level.shortName !== undefined) apiData.short_name = level.shortName;
    if (level.note !== undefined) apiData.note = level.note;
    if (level.sort !== undefined) apiData.sort = level.sort;
    if (level.isActive !== undefined) apiData.is_active = level.isActive;
    if (level.color !== undefined) apiData.color = level.color;

    const data = await fetchJson<any>(`${BASE_API}/system/career-levels/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapCareerLevelCategoryFromApi(data);
  },

  /** 删除职级 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/system/career-levels/${id}`, { method: 'DELETE' });
  },
};

export const departmentsApi = {
  /** 获取部门列表 */
  getAll: async (): Promise<DepartmentCategory[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/system/departments`);
    return data.map(mapDepartmentCategoryFromApi);
  },

  /** 创建部门 */
  create: async (department: DepartmentCategory): Promise<DepartmentCategory> => {
    const data = await fetchJson<any>(`${BASE_API}/system/departments`, {
      method: 'POST',
      body: JSON.stringify(mapDepartmentCategoryToApi(department)),
    });
    return mapDepartmentCategoryFromApi(data);
  },

  /** 更新部门 */
  update: async (id: string, department: Partial<DepartmentCategory>): Promise<DepartmentCategory> => {
    const apiData: any = {};
    if (department.parentId !== undefined) apiData.parent_id = department.parentId;
    if (department.isGroup !== undefined) apiData.is_group = department.isGroup;
    if (department.code !== undefined) apiData.code = department.code;
    if (department.nameCn !== undefined) apiData.name_cn = department.nameCn;
    if (department.nameEn !== undefined) apiData.name_en = department.nameEn;
    if (department.shortEn !== undefined) apiData.short_en = department.shortEn;
    if (department.pinyin !== undefined) apiData.pinyin = department.pinyin;
    if (department.color !== undefined) apiData.color = department.color;
    if (department.sort !== undefined) apiData.sort = department.sort;
    if (department.isActive !== undefined) apiData.is_active = department.isActive;

    const data = await fetchJson<any>(`${BASE_API}/system/departments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapDepartmentCategoryFromApi(data);
  },

  /** 删除部门 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/system/departments/${id}`, { method: 'DELETE' });
  },
};
