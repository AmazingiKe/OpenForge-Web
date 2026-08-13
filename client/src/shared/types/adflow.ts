/**
 * AdFlow 模块前端类型
 * 职责：定义 AdFlow 项目 / 标签 / 任务的前端 camelCase 形态
 * 场景：features/adflow + shared/api/adflow 共用
 * 可替换性：当 AdFlow 迁回 forge 主表后，本文件可整体并入 shared/types/index.ts
 */

// 项目类型字面值（live-action / cg / 自由扩展）
export type AdFlowProjectType = 'live-action' | 'cg' | string;

// Phase 字面值（与后端 schema 对齐：4 阶段 + custom）
export type AdFlowPhase =
  | 'creative'
  | 'preproduction'
  | 'production'
  | 'postproduction'
  | 'custom';

// 配色 key（与后端 color_theme 对齐）
export type AdFlowColorTheme = 'gray' | 'blue' | 'green' | 'orange' | 'purple' | string;

// ---------- Tag ----------

export interface AdFlowTag {
  id: string;
  name: string;
  phase: AdFlowPhase;
  color: string | null;
  icon: string | null;
  sort: number;
  isSystem: boolean;
  isActive: boolean;
  projectType: AdFlowProjectType;
  code: string | null;        // 归属组 code：同 code 即同组（英文命名），公共空间共享
  createdAt?: string;
  updatedAt?: string;
}

export interface AdFlowTagCreateInput {
  id?: string;
  name: string;
  phase: AdFlowPhase;
  color?: string | null;
  icon?: string | null;
  sort?: number;
  isSystem?: boolean;
  isActive?: boolean;
  projectType?: AdFlowProjectType;
  code?: string | null;
}

export interface AdFlowTagUpdateInput {
  name?: string;
  phase?: AdFlowPhase;
  color?: string | null;
  icon?: string | null;
  sort?: number;
  isActive?: boolean;
  projectType?: AdFlowProjectType;
  code?: string | null;
}

// ---------- Task ----------

export interface AdFlowTask {
  id: string;
  projectId: string;
  tagId: string;
  // 前端统一使用 ISO 字符串（YYYY-MM-DD 或完整 ISO），渲染层按需 trim
  startAt: string;
  endAt: string;
  ownerName: string | null;
  ownerUserId: string | null;
  rowOrder: number;
  /** 行分组键：同值的 task 渲染在同一甘特行；null = 独占一行 */
  rowGroupId: string | null;
  note: string | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdFlowTaskCreateInput {
  id?: string;
  tagId: string;
  startAt: string;
  endAt: string;
  ownerName?: string | null;
  ownerUserId?: string | null;
  rowOrder?: number;
  rowGroupId?: string | null;
  note?: string | null;
  isActive?: boolean;
}

export interface AdFlowTaskUpdateInput {
  id?: string; // 仅批量端点使用
  tagId?: string;
  startAt?: string;
  endAt?: string;
  ownerName?: string | null;
  ownerUserId?: string | null;
  rowOrder?: number;
  rowGroupId?: string | null;
  note?: string | null;
  isActive?: boolean;
}

// ---------- Project ----------

export interface AdFlowProject {
  id: string;
  name: string;
  client: string | null;
  code: string | null;
  startDate: string;
  endDate: string;
  isActive: boolean;
  projectType: AdFlowProjectType;
  projectTypeId: string | null;
  colorTheme: AdFlowColorTheme;
  ownerUserId: string | null;
  createdAt?: string;
  updatedAt?: string;
}

// 含 tasks + markers 的项目详情
export interface AdFlowProjectDetail extends AdFlowProject {
  tasks: AdFlowTask[];
  markers: AdFlowMarker[];
}

// ---------- Marker（项目日期标记 / 里程碑）----------

export type AdFlowMarkerKind = 'milestone' | 'meeting' | 'deadline' | 'custom' | string;

export interface AdFlowMarker {
  id: string;
  projectId: string;
  markerDate: string;       // YYYY-MM-DD（前端统一裁剪）
  label: string;
  color: string | null;
  icon: string | null;
  kind: AdFlowMarkerKind | null;
  note: string | null;
  sort: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdFlowMarkerCreateInput {
  id?: string;
  markerDate: string;
  label: string;
  color?: string | null;
  icon?: string | null;
  kind?: AdFlowMarkerKind | null;
  note?: string | null;
  sort?: number;
  isActive?: boolean;
}

export interface AdFlowMarkerUpdateInput {
  id?: string;
  markerDate?: string;
  label?: string;
  color?: string | null;
  icon?: string | null;
  kind?: AdFlowMarkerKind | null;
  note?: string | null;
  sort?: number;
  isActive?: boolean;
}

export interface AdFlowProjectCreateInput {
  id?: string;
  name: string;
  client?: string | null;
  code?: string | null;
  startDate: string;
  endDate: string;
  isActive?: boolean;
  projectType?: AdFlowProjectType;
  projectTypeId?: string | null;
  colorTheme?: AdFlowColorTheme;
  ownerUserId?: string | null;
}

export interface AdFlowProjectUpdateInput {
  name?: string;
  client?: string | null;
  code?: string | null;
  startDate?: string;
  endDate?: string;
  isActive?: boolean;
  projectType?: AdFlowProjectType;
  projectTypeId?: string | null;
  colorTheme?: AdFlowColorTheme;
}
