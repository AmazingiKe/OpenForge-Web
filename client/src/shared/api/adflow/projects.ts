/**
 * AdFlow Projects API
 * 职责：项目 CRUD + 详情（含 tasks）调用
 * 场景：features/adflow 状态层调用
 * 可替换性：迁回 forge 主表后，仅 endpoint 和 mapper 更新
 */
import { BASE_API, fetchJson } from '../_http';
import type {
  AdFlowProject,
  AdFlowProjectCreateInput,
  AdFlowProjectDetail,
  AdFlowProjectUpdateInput,
} from '@/shared/types/adflow';
import {
  mapProjectDetailFromApi,
  mapProjectFromApi,
  mapProjectToApiCreate,
  mapProjectToApiUpdate,
} from './_mappers';

const ENDPOINT = `${BASE_API}/adflow/projects`;

export const adflowProjectsApi = {
  /** 默认仅活动项目；传 includeArchived=true 同时返回归档项目（UI 分区展示） */
  list: async (options?: { includeArchived?: boolean }): Promise<AdFlowProject[]> => {
    const url =
      options?.includeArchived === true
        ? `${ENDPOINT}?include_archived=true`
        : ENDPOINT;
    const data = await fetchJson<any[]>(url);
    return data.map(mapProjectFromApi);
  },

  getDetail: async (id: string): Promise<AdFlowProjectDetail> => {
    const data = await fetchJson<any>(`${ENDPOINT}/${id}`);
    return mapProjectDetailFromApi(data);
  },

  create: async (input: AdFlowProjectCreateInput): Promise<AdFlowProject> => {
    const data = await fetchJson<any>(ENDPOINT, {
      method: 'POST',
      body: JSON.stringify(mapProjectToApiCreate(input)),
    });
    return mapProjectFromApi(data);
  },

  update: async (
    id: string,
    input: AdFlowProjectUpdateInput,
  ): Promise<AdFlowProject> => {
    const data = await fetchJson<any>(`${ENDPOINT}/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(mapProjectToApiUpdate(input)),
    });
    return mapProjectFromApi(data);
  },

  remove: async (id: string): Promise<void> => {
    await fetchJson<{ message: string }>(`${ENDPOINT}/${id}`, {
      method: 'DELETE',
    });
  },
};
