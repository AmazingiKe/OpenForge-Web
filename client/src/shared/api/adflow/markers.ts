/**
 * AdFlow Markers API
 * 职责：项目日期标记 CRUD + 批量更新（撤销/重做用）
 * 场景：甘特表头事件条 / 标记编辑弹窗
 * 可替换性：迁移到 forge milestones 后下线
 */
import { BASE_API, fetchJson } from '../_http';
import type {
  AdFlowMarker,
  AdFlowMarkerCreateInput,
  AdFlowMarkerUpdateInput,
} from '@/shared/types/adflow';
import {
  mapMarkerFromApi,
  mapMarkerToApiCreate,
  mapMarkerToApiUpdate,
} from './_mappers';

const PROJECT_MARKERS = (projectId: string) =>
  `${BASE_API}/adflow/projects/${projectId}/markers`;
const MARKER = (markerId: string) => `${BASE_API}/adflow/markers/${markerId}`;
const BATCH_UPDATE = `${BASE_API}/adflow/markers/batch-update`;

export const adflowMarkersApi = {
  list: async (projectId: string): Promise<AdFlowMarker[]> => {
    const data = await fetchJson<any[]>(PROJECT_MARKERS(projectId));
    return data.map(mapMarkerFromApi);
  },

  create: async (
    projectId: string,
    input: AdFlowMarkerCreateInput,
  ): Promise<AdFlowMarker> => {
    const data = await fetchJson<any>(PROJECT_MARKERS(projectId), {
      method: 'POST',
      body: JSON.stringify(mapMarkerToApiCreate(input)),
    });
    return mapMarkerFromApi(data);
  },

  update: async (id: string, input: AdFlowMarkerUpdateInput): Promise<AdFlowMarker> => {
    const data = await fetchJson<any>(MARKER(id), {
      method: 'PATCH',
      body: JSON.stringify(mapMarkerToApiUpdate(input)),
    });
    return mapMarkerFromApi(data);
  },

  batchUpdate: async (
    inputs: Array<AdFlowMarkerUpdateInput & { id: string }>,
  ): Promise<AdFlowMarker[]> => {
    const payload = inputs.map(mapMarkerToApiUpdate);
    const data = await fetchJson<any[]>(BATCH_UPDATE, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.map(mapMarkerFromApi);
  },

  remove: async (id: string): Promise<void> => {
    await fetchJson<{ message: string }>(MARKER(id), { method: 'DELETE' });
  },
};
