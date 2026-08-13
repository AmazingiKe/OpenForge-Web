/**
 * Timeline 组件类型定义
 * 职责：定义 Timeline 相关的所有类型与接口
 * 场景：供 useTimeline Hook 与各子组件共享类型
 * 可替换性：纯类型文件，无运行时依赖
 */

import type { User, UserRate, Project } from '@/shared/types';

/** @deprecated Legacy Task type for compatibility */
export interface Task {
  id: string;              // 复合身份 encodeTaskKey(unitId, spanId)，一条 bar 唯一（ADR-0009）
  /** 聚合根 WorkUnit id（同任务多段共享） */
  unitId?: string;
  /** 段 TimeSpan id（区分同任务的不同 bar） */
  spanId?: string;
  /** link id：布局写入定位用（一条 link = 一条 bar） */
  linkId?: string;
  name: string;
  startDate: string;
  endDate?: string;
  userId?: string;
  projectId?: string;
  status: string;
  parentId?: string;
  shotId?: string;
  /** 任务类型：task=普通任务 group=任务组 wecom-approval=企业微信审批事件 */
  type?: 'task' | 'group' | 'wecom-approval';
  abnormalDuration?: number;
  collaboratorIds?: string[];
  laneIndex?: number;
  duration: number;
  workKindId?: string;
  /** 可选编码，流程视图中按此排序 */
  code?: string;
  /** 新建任务时可选：分类 */
  category?: string;
  /** 新建任务时可选：子分类 */
  subCategory?: string;
  /** 企业微信审批类型（sp_type）：1=请假 3=出差 4=外出 5=加班 6=调班 */
  wecomApprovalType?: number;
  /** 企业微信审批状态（sp_status）：2=已通过 */
  wecomApprovalStatus?: number;
  /** 该 bar 在所属任务多段中的序号（按 startAt 升序，0 = 首段） */
  unitSpanIndex?: number;
  /** 所属任务的总段数（≥2 才触发多段视觉归属） */
  unitSpanCount?: number;
}

/** 可绑定时间段的任务候选（unit 粒度，含 0 段任务）：SpanAssignDialog 搜索/排序的数据源 */
export interface AssignableUnit {
  unitId: string;
  name: string;
  code: string;
  projectId?: string;
  assigneeId?: string;
  /** 工种 / 业务分类 id：镜头库按其顶层大类分组 */
  workKindId?: string;
  /** 现有时间段数：0 = 待排期（候选置顶） */
  spanCount: number;
}

export interface TimelineProps {
  users: User[];
  userRates: UserRate[];
  tasks: Task[];
  projects: Project[];
  currentUserAuthority: string;
  startDate: Date;
  onUpdateTask?: (task: Task) => void;
  /** 时间段绑定任务的候选列表（unit 粒度，含 0 段任务） */
  assignableUnits?: AssignableUnit[];
  /** 给任务追加一段时间（添加模式拖拽 → 选任务确认）：段落在任务 assignee 行 */
  onAddTimeSpan?: (unitId: string, span: { startAt: string; endAt: string }) => void;
  onDeleteTask?: (taskId: string) => void;
  /** 删除一段时间条：软删该段（任务本体保留，删到 0 段任务仍在），可撤销 */
  onRemoveTimeSpan?: (unitId: string, spanId: string) => void;
  /** 切割时间条：同一任务下「原段缩短 + 新增一段」（切段不切任务），rowIndex 为两段同行行号 */
  onSplitTask?: (unitId: string, spanId: string, splitAtISO: string, rowIndex: number) => void;
  /** 裁剪节假日：跨假期的段拆成多个工作段（裁段不裁任务），支持多选批量，可撤销 */
  onTrimHolidaySpans?: (taskIds: string[]) => void;
  soloProjectId: string | null;
  setSoloProjectId: (id: string | null) => void;
}

/** 任务表单状态 */
export interface TaskFormState {
  projectId: string;
  workKindId: string;
  name: string;
  code: string;
  startDate: string;
  startHalfDay: 'AM' | 'PM';
  endDate: string;
  endHalfDay: 'AM' | 'PM';
  status: string;
  collaboratorIds: string[];
}

/** 视图模式类型 */
export type ViewMode = 'user' | 'project';

/** 行类型 */
export type RowType = 'user' | 'project';

/** 处理后的行数据 */
export interface ProcessedRow {
  id: string;
  type: RowType;
  data: User | Project;
  tasks: (Task & { laneIndex: number })[];
  rowHeight: number;
  laneCount: number;
}

/** 任务弹窗状态 */
export interface TaskModalState {
  isOpen: boolean;
  mode: 'create' | 'edit';
  rowId: string | null;
  date: Date | null;
  taskId?: string;
}

/** 拖拽提示状态 */
export interface DragTooltipState {
  x: number;
  y: number;
  date: Date;
}

/** 悬浮提示状态 */
export interface HoverTooltipState {
  task: Task;
  x: number;
  y: number;
}

/** Ghost 任务状态（添加模式预览） */
export interface GhostTaskState {
  rowId: string;
  date: Date;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Draft 任务状态（拖拽创建中） */
export interface DraftTaskState {
  rowId: string;
  startDate: Date;
  duration: number;
  top?: number;
}

/** 剪切悬浮状态 */
export interface SplitHoverState {
  taskId: string;
  x: number;
}

/** 交互起始信息 */
export interface InteractionStartInfo {
  x: number;
  y: number;
  initialDate: Date;
  initialDuration: number;
  initialFeedbackDuration: number;
  hasMoved: boolean;
}

/** 创建起始信息 */
export interface CreationStartInfo {
  rowId: string;
  date: Date;
  x: number;
  top: number;
}
