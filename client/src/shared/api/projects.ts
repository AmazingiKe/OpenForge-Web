import { Project, ProjectFinancials } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// --- Mappers ---

function mapProjectFromApi(data: any): Project {
  const createdAt =
    data.created_at != null
      ? typeof data.created_at === 'string'
        ? data.created_at
        : new Date(data.created_at).toISOString()
      : undefined;
  return {
    id: data.id,
    name: data.name,
    code: data.code,
    projectTypeId: data.project_type_id,
    oaCode: data.oa_code,
    isActive: data.is_active,
    colorTheme: data.color_theme,
    startDate: data.start_date,
    deliveryDate: data.delivery_date,
    pmLeadIds: data.pm_lead_ids,
    pdLeadIds: data.pd_lead_ids,
    createdAt,
  };
}

function mapProjectToApi(project: Partial<Project> & { id: string; code: string }): any {
  return {
    id: project.id,
    name: project.name,
    code: project.code,
    project_type_id: project.projectTypeId,
    oa_code: project.oaCode,
    is_active: project.isActive,
    budget: project.budget,
    color_theme: project.colorTheme,
    start_date: project.startDate,
    delivery_date: project.deliveryDate,
    pm_lead_ids: project.pmLeadIds,
    pd_lead_ids: project.pdLeadIds,
  };
}

// --- API ---

export const projectsApi = {
  /** 获取项目列表 */
  getAll: async (): Promise<Project[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/flow/projects`);
    return data.map(mapProjectFromApi);
  },
  /** 获取项目财务字段 (FINANCIAL.VIEW 把门, 与引用形态分离) */
  getFinancials: async (): Promise<ProjectFinancials[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/flow/projects/financials`);
    return data.map((item) => ({
      id: item.id,
      budget: item.budget,
    }));
  },
  /** 获取项目详情 */
  get: async (id: string): Promise<Project> => {
    const data = await fetchJson<any>(`${BASE_API}/flow/projects/${id}`);
    return mapProjectFromApi(data);
  },
  /** 创建项目 */
  create: async (project: Project): Promise<Project> => {
    const data = await fetchJson<any>(`${BASE_API}/flow/projects`, {
      method: 'POST',
      body: JSON.stringify(mapProjectToApi(project)),
    });
    return mapProjectFromApi(data);
  },
  /** 更新项目 */
  update: async (id: string, project: Partial<Project>): Promise<Project> => {
    const apiData: any = {};
    if (project.name !== undefined) apiData.name = project.name;
    if (project.code !== undefined) apiData.code = project.code;
    if (project.projectTypeId !== undefined) {
      apiData.project_type_id = project.projectTypeId;
    }
    if (project.oaCode !== undefined) apiData.oa_code = project.oaCode;
    if (project.isActive !== undefined) apiData.is_active = project.isActive;
    if (project.budget !== undefined) apiData.budget = project.budget;
    if (project.colorTheme !== undefined) apiData.color_theme = project.colorTheme;
    if (project.startDate !== undefined) apiData.start_date = project.startDate;
    if (project.deliveryDate !== undefined) apiData.delivery_date = project.deliveryDate;
    if (project.pmLeadIds !== undefined) apiData.pm_lead_ids = project.pmLeadIds;
    if (project.pdLeadIds !== undefined) apiData.pd_lead_ids = project.pdLeadIds;

    const data = await fetchJson<any>(`${BASE_API}/flow/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapProjectFromApi(data);
  },
  /** 删除项目 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/flow/projects/${id}`, { method: 'DELETE' });
  },
};
