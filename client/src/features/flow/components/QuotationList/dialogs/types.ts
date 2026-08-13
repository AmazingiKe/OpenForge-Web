/**
 * 弹窗组件共用类型定义
 * 职责: 定义所有弹窗的 Props 接口，实现类型解耦
 * 场景: WorkUnitList 弹窗拆分后的类型统一入口
 * 可替换性: 可独立替换具体弹窗类型，不影响其他组件
 */

import type { User, Project, WorkKindCategory, Currency } from '@/shared/types';
import type { TaskFormErrors } from './quotationTaskFormSchema';
import type { HalfDay } from '@/shared/time';

/** 任务状态分类（从 useCategories 获取） */
export interface TaskStatusCategory {
  id: string;
  name: string;
  sort: number;
  color?: string;
}
import type { TaskCategory } from '../types';

/** 基础弹窗 Props */
export interface BaseDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

/** 确认类弹窗 Props */
export interface ConfirmDialogProps extends BaseDialogProps {
  onConfirm: () => void;
}

/** 批量编辑数据结构 */
export interface BatchUpdateData {
  projectId?: string;
  status?: string;
  userId?: string;
  startDate?: string;
  endDate?: string;
  workKindId?: string;
  isNonProjectExpense?: boolean | null;
}

/** 半天类型唯一住所在 shared/time（ADR-0014），re-export 保持既有 import 路径稳定 */
export type { HalfDay };

/** 创建态的附加时间段草稿（首段仍住 startDate/endDate 等现有字段） */
export interface TimeSpanDraft {
  startDate: string;
  endDate: string;
  startHalfDay: HalfDay;
  endHalfDay: HalfDay;
}

/** 任务表单数据结构 */
export interface TaskFormData {
  name: string;
  code: string;
  workKindId: string;
  duration: number;
  userId: string;
  projectId: string;
  isNonProjectExpense: boolean;
  startDate: string;
  endDate: string;
  startHalfDay: HalfDay;
  endHalfDay: HalfDay;
  revenue: number;
  location: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  currency: Currency;
  occurredAt: string;
  supplier: string;
  categoryCode: string;
  invoice: string;
  extraOccurrenceMode: 'point' | 'range';
  isManualName: boolean;
  isManualCode: boolean;
  pipelineStepIds: string[]; // 制作环节 ID 列表
  appendStepSuffixToName?: boolean; // 任务名称加环节英文简写后缀，默认 true
  /** 指定初始状态 id；在状态分类中命中时优先于默认 TODO（时间线创建带状态选择） */
  statusId?: string;
  /** 允许不选制作环节创建单任务（仅时间线等无环节面板的入口置 true） */
  allowCreateWithoutPipelineStep?: boolean;
  /** 首段之外的附加排期段；创建时与首段一并展开为 N 个 TimeSpan（ADR-0009 v2） */
  additionalTimeSpans: TimeSpanDraft[];
}

/** 单字段批量编辑字段类型 */
export type BulkEditField = 'userId' | 'startDate' | 'endDate';

/** 编辑态多段锁：任务有多个时间段时弹窗日期只读，多段管理收敛到排期列 ScheduleCell */
export interface MultiSpanLockInfo {
  /** 聚合范围展示文案，如 "2026-06-09 → 2026-06-20" */
  rangeLabel: string;
  /** 时间段数量（> 1 才会出现本锁） */
  count: number;
}

// ====== 各弹窗专用 Props ======

/** 批量编辑弹窗 Props */
export interface BatchEditDialogProps extends BaseDialogProps {
  selectedCount: number;
  currentCategory: TaskCategory;
  values: BatchUpdateData;
  onChange: (updates: Partial<BatchUpdateData>) => void;
  onConfirm: () => void;
  onClear: () => void;
  projects: Project[];
  taskStatuses: TaskStatusCategory[];
  formResources: User[];
  workKinds: WorkKindCategory[];
  /** Zod 校验错误（顶部条 + 字段下方红字），由调用方在 onConfirm 前填充 */
  errors?: TaskFormErrors;
}

/** 批量删除确认弹窗 Props */
export interface BatchDeleteConfirmDialogProps extends ConfirmDialogProps {
  selectedCount: number;
}

/** 单字段批量编辑弹窗 Props */
export interface BulkEditValueDialogProps extends BaseDialogProps {
  field: BulkEditField | null;
  value: string;
  onValueChange: (value: string) => void;
  onConfirm: () => void;
  formResources: User[];
  /** 单字段错误消息（必填类校验失败时显示） */
  error?: string | null;
}

/** 任务表单弹窗 Props */
export interface TaskFormDialogProps extends BaseDialogProps {
  mode: 'create' | 'edit';
  category: TaskCategory;
  values: TaskFormData;
  onChange: (values: Partial<TaskFormData>) => void;
  onSubmit: () => void;
  getCategoryLabel: (cat: TaskCategory) => string;
  workKinds: WorkKindCategory[];
  projects: Project[];
  formResources: User[];
  existingCodes: { code: string }[];
  selectedProjectId?: string | null;
  editingTaskId?: string | null;
  /** Zod 校验错误，由 useTaskForm 提交时填充；undefined / 空对象表示无错 */
  errors?: TaskFormErrors;
  /** 编辑多段任务时由调用方注入；存在即锁定日期区，保存不回写时间段 */
  multiSpanLock?: MultiSpanLockInfo;
}

/** 按类型拆分后的任务表单弹窗公共 Props（无 category） */
export type TaskFormDialogPropsBase = Omit<TaskFormDialogProps, 'category'>;

/** 非项目确认弹窗 Props - 直接使用 ConfirmDialogProps */
export type NonProjectConfirmDialogProps = ConfirmDialogProps;
