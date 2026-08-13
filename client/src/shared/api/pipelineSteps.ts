import { PipelineStep } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// =========================================================================
// Mappers
// =========================================================================

function mapPipelineStepFromApi(data: any): PipelineStep {
  return {
    id: data.id,
    parentId: data.parent_id,
    code: data.code,
    shorten: data.shorten,
    name: data.name,
    nameEn: data.name_en,
    materializedPath: data.materialized_path,
    isGroup: data.is_group,
    isActive: data.is_active,
    isSystem: data.is_system,
    color: data.color,
    icon: data.icon,
    note: data.note,
    sort: data.sort,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapPipelineStepToApi(step: Partial<PipelineStep> & { id: string; code: string; name: string }): any {
  return {
    id: step.id,
    parent_id: step.parentId,
    code: step.code,
    shorten: step.shorten,
    name: step.name,
    name_en: step.nameEn,
    // materialized_path 由后端自动计算，不再前端传递
    is_group: step.isGroup,
    is_active: step.isActive,
    is_system: step.isSystem,
    color: step.color,
    icon: step.icon,
    note: step.note,
    sort: step.sort,
  };
}

// =========================================================================
// API 对象
// =========================================================================

export const pipelineStepsApi = {
  /** 获取所有制作环节 */
  getAll: async (): Promise<PipelineStep[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/flow/pipeline-steps`);
    return data.map(mapPipelineStepFromApi);
  },

  /** 创建制作环节 */
  create: async (step: PipelineStep): Promise<PipelineStep> => {
    const data = await fetchJson<any>(`${BASE_API}/flow/pipeline-steps`, {
      method: 'POST',
      body: JSON.stringify(mapPipelineStepToApi(step)),
    });
    return mapPipelineStepFromApi(data);
  },

  /** 更新制作环节 */
  update: async (id: string, step: Partial<PipelineStep>): Promise<PipelineStep> => {
    const apiData: any = {};
    if (step.parentId !== undefined) apiData.parent_id = step.parentId;
    if (step.code !== undefined) apiData.code = step.code;
    if (step.shorten !== undefined) apiData.shorten = step.shorten;
    if (step.name !== undefined) apiData.name = step.name;
    if (step.nameEn !== undefined) apiData.name_en = step.nameEn;
    // materialized_path 由后端自动计算，不再前端传递
    if (step.isGroup !== undefined) apiData.is_group = step.isGroup;
    if (step.isActive !== undefined) apiData.is_active = step.isActive;
    if (step.isSystem !== undefined) apiData.is_system = step.isSystem;
    if (step.color !== undefined) apiData.color = step.color;
    if (step.icon !== undefined) apiData.icon = step.icon;
    if (step.note !== undefined) apiData.note = step.note;
    if (step.sort !== undefined) apiData.sort = step.sort;

    const data = await fetchJson<any>(`${BASE_API}/flow/pipeline-steps/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapPipelineStepFromApi(data);
  },

  /** 删除制作环节 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/flow/pipeline-steps/${id}`, { method: 'DELETE' });
  },
};
