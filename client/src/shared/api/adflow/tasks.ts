/**
 * AdFlow Tasks API
 * 职责：任务 CRUD + 批量更新（撤销/重做用）
 * 场景：甘特拖拽/缩放/创建/删除/撤销
 * 可替换性：迁回 forge 主表后，endpoint 与 mapper 同步更新
 */
import { BASE_API, fetchJson } from '../_http';
import type {
  AdFlowTask,
  AdFlowTaskCreateInput,
  AdFlowTaskUpdateInput,
} from '@/shared/types/adflow';
import {
  mapTaskFromApi,
  mapTaskToApiCreate,
  mapTaskToApiUpdate,
} from './_mappers';

const PROJECT_TASKS = (projectId: string) =>
  `${BASE_API}/adflow/projects/${projectId}/tasks`;
const TASK = (taskId: string) => `${BASE_API}/adflow/tasks/${taskId}`;
const BATCH_UPDATE = `${BASE_API}/adflow/tasks/batch-update`;

export const adflowTasksApi = {
  list: async (projectId: string): Promise<AdFlowTask[]> => {
    const data = await fetchJson<any[]>(PROJECT_TASKS(projectId));
    return data.map(mapTaskFromApi);
  },

  create: async (
    projectId: string,
    input: AdFlowTaskCreateInput,
  ): Promise<AdFlowTask> => {
    const data = await fetchJson<any>(PROJECT_TASKS(projectId), {
      method: 'POST',
      body: JSON.stringify(mapTaskToApiCreate(input)),
    });
    return mapTaskFromApi(data);
  },

  update: async (id: string, input: AdFlowTaskUpdateInput): Promise<AdFlowTask> => {
    const data = await fetchJson<any>(TASK(id), {
      method: 'PATCH',
      body: JSON.stringify(mapTaskToApiUpdate(input)),
    });
    return mapTaskFromApi(data);
  },

  /** 批量更新（单事务原子）：撤销/重做、行重排等场景使用 */
  batchUpdate: async (
    inputs: Array<AdFlowTaskUpdateInput & { id: string }>,
  ): Promise<AdFlowTask[]> => {
    const payload = inputs.map(mapTaskToApiUpdate);
    const data = await fetchJson<any[]>(BATCH_UPDATE, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.map(mapTaskFromApi);
  },

  remove: async (id: string): Promise<void> => {
    await fetchJson<{ message: string }>(TASK(id), {
      method: 'DELETE',
    });
  },
};
