/**
 * AdFlow Tags API
 * 职责：标签 CRUD（系统标签 + 自定义标签）
 * 场景：features/adflow 标签池、标签管理弹窗
 * 可替换性：未来标签合并进 forge 字典时，仅替换 endpoint
 */
import { BASE_API, fetchJson } from '../_http';
import type {
  AdFlowTag,
  AdFlowTagCreateInput,
  AdFlowTagUpdateInput,
} from '@/shared/types/adflow';
import {
  mapTagFromApi,
  mapTagToApiCreate,
  mapTagToApiUpdate,
} from './_mappers';

const ENDPOINT = `${BASE_API}/adflow/tags`;

export const adflowTagsApi = {
  list: async (): Promise<AdFlowTag[]> => {
    const data = await fetchJson<any[]>(ENDPOINT);
    return data.map(mapTagFromApi);
  },

  create: async (input: AdFlowTagCreateInput): Promise<AdFlowTag> => {
    const data = await fetchJson<any>(ENDPOINT, {
      method: 'POST',
      body: JSON.stringify(mapTagToApiCreate(input)),
    });
    return mapTagFromApi(data);
  },

  update: async (id: string, input: AdFlowTagUpdateInput): Promise<AdFlowTag> => {
    const data = await fetchJson<any>(`${ENDPOINT}/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(mapTagToApiUpdate(input)),
    });
    return mapTagFromApi(data);
  },

  remove: async (id: string): Promise<void> => {
    await fetchJson<{ message: string }>(`${ENDPOINT}/${id}`, {
      method: 'DELETE',
    });
  },

  // 重命名自定义分组：后端把 oldCode 组下所有标签的 code 批量改为 newCode
  renameGroup: async (oldCode: string, newCode: string): Promise<void> => {
    await fetchJson<{ renamed: number; new_code: string }>(`${ENDPOINT}/groups/rename`, {
      method: 'POST',
      body: JSON.stringify({ old_code: oldCode, new_code: newCode }),
    });
  },
};
