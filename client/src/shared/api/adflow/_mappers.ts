/**
 * AdFlow API 字段映射
 * 职责：snake_case (后端) ↔ camelCase (前端) 单一映射点
 * 场景：projects/tags/tasks 三个 api 文件共用
 * 可替换性：后续迁回 forge 主表后，仅本文件需要随 schema 调整
 */
import type {
  AdFlowMarker,
  AdFlowMarkerCreateInput,
  AdFlowMarkerUpdateInput,
  AdFlowProject,
  AdFlowProjectCreateInput,
  AdFlowProjectDetail,
  AdFlowProjectUpdateInput,
  AdFlowTag,
  AdFlowTagCreateInput,
  AdFlowTagUpdateInput,
  AdFlowTask,
  AdFlowTaskCreateInput,
  AdFlowTaskUpdateInput,
} from '@/shared/types/adflow';

// ---------- Tag ----------

export function mapTagFromApi(data: any): AdFlowTag {
  return {
    id: data.id,
    name: data.name,
    phase: data.phase,
    color: data.color ?? null,
    icon: data.icon ?? null,
    sort: data.sort ?? 0,
    isSystem: Boolean(data.is_system),
    isActive: data.is_active !== false,
    projectType: data.project_type ?? 'live-action',
    code: data.code ?? null,
    createdAt: data.created_at ?? undefined,
    updatedAt: data.updated_at ?? undefined,
  };
}

export function mapTagToApiCreate(input: AdFlowTagCreateInput): any {
  return {
    id: input.id,
    name: input.name,
    phase: input.phase,
    color: input.color ?? null,
    icon: input.icon ?? null,
    sort: input.sort ?? 0,
    is_system: input.isSystem ?? false,
    is_active: input.isActive ?? true,
    project_type: input.projectType ?? 'live-action',
    code: input.code ?? null,
  };
}

export function mapTagToApiUpdate(input: AdFlowTagUpdateInput): any {
  const payload: Record<string, unknown> = {};
  if (input.name !== undefined) payload.name = input.name;
  if (input.phase !== undefined) payload.phase = input.phase;
  if (input.color !== undefined) payload.color = input.color;
  if (input.icon !== undefined) payload.icon = input.icon;
  if (input.sort !== undefined) payload.sort = input.sort;
  if (input.isActive !== undefined) payload.is_active = input.isActive;
  if (input.projectType !== undefined) payload.project_type = input.projectType;
  if (input.code !== undefined) payload.code = input.code;
  return payload;
}

// ---------- Task ----------

export function mapTaskFromApi(data: any): AdFlowTask {
  return {
    id: data.id,
    projectId: data.project_id,
    tagId: data.tag_id,
    startAt: data.start_at,
    endAt: data.end_at,
    ownerName: data.owner_name ?? null,
    ownerUserId: data.owner_user_id ?? null,
    rowOrder: data.row_order ?? 0,
    rowGroupId: data.row_group_id ?? null,
    note: data.note ?? null,
    isActive: data.is_active !== false,
    createdAt: data.created_at ?? undefined,
    updatedAt: data.updated_at ?? undefined,
  };
}

export function mapTaskToApiCreate(input: AdFlowTaskCreateInput): any {
  return {
    id: input.id,
    tag_id: input.tagId,
    start_at: input.startAt,
    end_at: input.endAt,
    owner_name: input.ownerName ?? null,
    owner_user_id: input.ownerUserId ?? null,
    row_order: input.rowOrder ?? 0,
    row_group_id: input.rowGroupId ?? null,
    note: input.note ?? null,
    is_active: input.isActive ?? true,
  };
}

export function mapTaskToApiUpdate(input: AdFlowTaskUpdateInput): any {
  const payload: Record<string, unknown> = {};
  if (input.id !== undefined) payload.id = input.id;
  if (input.tagId !== undefined) payload.tag_id = input.tagId;
  if (input.startAt !== undefined) payload.start_at = input.startAt;
  if (input.endAt !== undefined) payload.end_at = input.endAt;
  if (input.ownerName !== undefined) payload.owner_name = input.ownerName;
  if (input.ownerUserId !== undefined) payload.owner_user_id = input.ownerUserId;
  if (input.rowOrder !== undefined) payload.row_order = input.rowOrder;
  if (input.rowGroupId !== undefined) payload.row_group_id = input.rowGroupId;
  if (input.note !== undefined) payload.note = input.note;
  if (input.isActive !== undefined) payload.is_active = input.isActive;
  return payload;
}

// ---------- Project ----------

export function mapProjectFromApi(data: any): AdFlowProject {
  return {
    id: data.id,
    name: data.name,
    client: data.client ?? null,
    code: data.code ?? null,
    startDate: data.start_date,
    endDate: data.end_date,
    isActive: data.is_active !== false,
    projectType: data.project_type ?? 'live-action',
    projectTypeId: data.project_type_id ?? null,
    colorTheme: data.color_theme ?? 'gray',
    ownerUserId: data.owner_user_id ?? null,
    createdAt: data.created_at ?? undefined,
    updatedAt: data.updated_at ?? undefined,
  };
}

export function mapProjectDetailFromApi(data: any): AdFlowProjectDetail {
  const base = mapProjectFromApi(data);
  const tasks: AdFlowTask[] = (data.tasks ?? []).map(mapTaskFromApi);
  const markers: AdFlowMarker[] = (data.markers ?? []).map(mapMarkerFromApi);
  return { ...base, tasks, markers };
}

// ---------- Marker ----------

function trimDate(value: any): string {
  if (!value) return '';
  return String(value).slice(0, 10);
}

export function mapMarkerFromApi(data: any): AdFlowMarker {
  return {
    id: data.id,
    projectId: data.project_id,
    markerDate: trimDate(data.marker_date),
    label: data.label,
    color: data.color ?? null,
    icon: data.icon ?? null,
    kind: data.kind ?? null,
    note: data.note ?? null,
    sort: data.sort ?? 0,
    isActive: data.is_active !== false,
    createdAt: data.created_at ?? undefined,
    updatedAt: data.updated_at ?? undefined,
  };
}

export function mapMarkerToApiCreate(input: AdFlowMarkerCreateInput): any {
  return {
    id: input.id,
    marker_date: input.markerDate,
    label: input.label,
    color: input.color ?? null,
    icon: input.icon ?? null,
    kind: input.kind ?? null,
    note: input.note ?? null,
    sort: input.sort ?? 0,
    is_active: input.isActive ?? true,
  };
}

export function mapMarkerToApiUpdate(input: AdFlowMarkerUpdateInput): any {
  const payload: Record<string, unknown> = {};
  if (input.id !== undefined) payload.id = input.id;
  if (input.markerDate !== undefined) payload.marker_date = input.markerDate;
  if (input.label !== undefined) payload.label = input.label;
  if (input.color !== undefined) payload.color = input.color;
  if (input.icon !== undefined) payload.icon = input.icon;
  if (input.kind !== undefined) payload.kind = input.kind;
  if (input.note !== undefined) payload.note = input.note;
  if (input.sort !== undefined) payload.sort = input.sort;
  if (input.isActive !== undefined) payload.is_active = input.isActive;
  return payload;
}

export function mapProjectToApiCreate(input: AdFlowProjectCreateInput): any {
  return {
    id: input.id,
    name: input.name,
    client: input.client ?? null,
    code: input.code ?? null,
    start_date: input.startDate,
    end_date: input.endDate,
    is_active: input.isActive ?? true,
    project_type: input.projectType ?? 'live-action',
    project_type_id: input.projectTypeId ?? null,
    color_theme: input.colorTheme ?? 'gray',
    owner_user_id: input.ownerUserId ?? null,
  };
}

export function mapProjectToApiUpdate(input: AdFlowProjectUpdateInput): any {
  const payload: Record<string, unknown> = {};
  if (input.name !== undefined) payload.name = input.name;
  if (input.client !== undefined) payload.client = input.client;
  if (input.code !== undefined) payload.code = input.code;
  if (input.startDate !== undefined) payload.start_date = input.startDate;
  if (input.endDate !== undefined) payload.end_date = input.endDate;
  if (input.isActive !== undefined) payload.is_active = input.isActive;
  if (input.projectType !== undefined) payload.project_type = input.projectType;
  if (input.projectTypeId !== undefined) payload.project_type_id = input.projectTypeId;
  if (input.colorTheme !== undefined) payload.color_theme = input.colorTheme;
  return payload;
}
