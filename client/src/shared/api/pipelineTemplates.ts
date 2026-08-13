import { PipelineTemplate } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// =========================================================================
// Mappers（snake_case ↔ camelCase）
// =========================================================================

function mapFromApi(data: any): PipelineTemplate {
  return {
    id: data.id,
    name: data.name,
    stepIds: data.step_ids ?? [],
    isActive: data.is_active,
    sort: data.sort,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapToApi(template: Partial<PipelineTemplate>): any {
  const out: any = {};
  if (template.id !== undefined) out.id = template.id;
  if (template.name !== undefined) out.name = template.name;
  if (template.stepIds !== undefined) out.step_ids = template.stepIds;
  if (template.isActive !== undefined) out.is_active = template.isActive;
  if (template.sort !== undefined) out.sort = template.sort;
  return out;
}

// =========================================================================
// API 对象
// =========================================================================

export const pipelineTemplatesApi = {
  /** 获取所有制作环节预设（后端按 sort 升序） */
  getAll: async (): Promise<PipelineTemplate[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/flow/pipeline-templates`);
    return data.map(mapFromApi);
  },

  /** 创建预设 */
  create: async (template: PipelineTemplate): Promise<PipelineTemplate> => {
    const data = await fetchJson<any>(`${BASE_API}/flow/pipeline-templates`, {
      method: 'POST',
      body: JSON.stringify(mapToApi(template)),
    });
    return mapFromApi(data);
  },

  /** 更新预设（字段级 patch） */
  update: async (id: string, patch: Partial<PipelineTemplate>): Promise<PipelineTemplate> => {
    const data = await fetchJson<any>(`${BASE_API}/flow/pipeline-templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(mapToApi(patch)),
    });
    return mapFromApi(data);
  },

  /** 删除预设 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/flow/pipeline-templates/${id}`, { method: 'DELETE' });
  },
};
