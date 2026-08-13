/**
 * 时间线创建表单 → 通用任务创建表单 的适配器（唯一住所）
 * 职责：把 Timeline 自有弹窗的 TaskFormState 映射成 runTaskCreate 可消费的 TaskFormData，
 *       并按所选 workKind 推导创建策略类别
 * 场景：时间线空白处拖拽/双击新建任务（收编遗留 handleAddTask 孤岛，ADR-0009 v2）
 * 可替换性：时间线表单形态变更只改此处；机制层 runTaskCreate 与策略层不感知时间线
 */
import type { WorkKindCategory, DetailTableCode } from '@/shared/types';
import type { TaskFormData } from '../QuotationList/dialogs/types';
import type { TaskCategory } from '../QuotationList/types';
import { createInitialTaskForm } from '../QuotationList/dialogs/shared/initialTaskForm';
import type { TaskFormState } from './types';

/** detailTableCode → 创建策略类别 的唯一映射 */
const DETAIL_CODE_TO_CATEGORY: Record<DetailTableCode, TaskCategory> = {
  PRODUCTION: 'Production',
  INTERNAL: 'General',
  EXTRA: 'Extra',
  OUTSOURCE: 'Outsource',
};

/** workKind 无明细表映射时的兜底类别（时间线历史行为即按制作处理） */
const FALLBACK_CATEGORY: TaskCategory = 'Production';

/** 按所选 workKind 的明细表映射推导创建策略类别 */
export function resolveTimelineTaskCategory(
  workKinds: WorkKindCategory[],
  workKindId: string,
): TaskCategory {
  const workKind = workKinds.find((k) => k.id === workKindId);
  if (!workKind || !workKind.detailTableCode) {
    return FALLBACK_CATEGORY;
  }
  return DETAIL_CODE_TO_CATEGORY[workKind.detailTableCode];
}

/** 时间线弹窗表单 → 通用创建表单（rowUserId 为时间线行归属人，项目视图下为空） */
export function buildTaskFormDataFromTimeline(
  values: TaskFormState,
  rowUserId: string,
): TaskFormData {
  return {
    ...createInitialTaskForm(),
    name: values.name,
    code: values.code,
    workKindId: values.workKindId,
    projectId: values.projectId,
    userId: rowUserId,
    startDate: values.startDate,
    endDate: values.endDate,
    startHalfDay: values.startHalfDay,
    endHalfDay: values.endHalfDay,
    statusId: values.status,
    // 时间线无环节面板：授权 production 策略降级产出单个无环节任务
    allowCreateWithoutPipelineStep: true,
  };
}
