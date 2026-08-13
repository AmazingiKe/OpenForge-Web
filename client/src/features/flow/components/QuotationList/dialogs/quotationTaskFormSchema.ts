import { z } from 'zod'
import type { TaskCategory } from '../types'

/**
 * 报价单四类任务（Production/Outsource/Internal/Extra）表单 Schema
 * 职责：单一来源的字段校验规则，按 TaskCategory 分支
 * 场景：useTaskForm 提交前校验 + Dialog 内联错误展示
 * 可替换性：扩展字段或加业务规则仅改本文件
 */

const halfDay = z.enum(['AM', 'PM'])

/** 附加排期段草稿：创建态多段录入，每段必须完整且不倒置 */
const timeSpanDraft = z
  .object({
    startDate: z.string().min(1, '附加段开始日期必填'),
    endDate: z.string().min(1, '附加段结束日期必填'),
    startHalfDay: halfDay,
    endHalfDay: halfDay,
  })
  .refine((v) => v.endDate >= v.startDate, { message: '附加段结束不能早于开始' })

const baseShape = {
  name: z.string().trim().min(1, '任务名称必填').max(120, '任务名称不超过 120 字符'),
  code: z.string().trim().min(1, '任务编码必填'),
  workKindId: z.string().min(1, '请选择业务子类'),
  startDate: z.string().min(1, '开始日期必填'),
  endDate: z.string(),
  startHalfDay: halfDay,
  endHalfDay: halfDay,
  userId: z.string(),
  projectId: z.string(),
  isNonProjectExpense: z.boolean(),
  additionalTimeSpans: z.array(timeSpanDraft),
}

/** Production：负责人可空；Outsource：vendor 必填（复用 userId 字段）；其余必填 */
export const productionSchema = z.object({
  ...baseShape,
  pipelineStepIds: z.array(z.string()),
  appendStepSuffixToName: z.boolean().optional(),
})

export const outsourceSchema = z.object({
  ...baseShape,
  userId: z.string().min(1, '请选择外包供应商'),
  quantity: z.number().nonnegative('数量不能为负'),
  unitPrice: z.number().nonnegative('单价不能为负'),
  amount: z.number().positive('请填写金额'),
})

export const internalSchema = z.object({
  ...baseShape,
  userId: z.string().min(1, '请选择负责人'),
  location: z.string(),
})

export const extraSchema = z.object({
  ...baseShape,
  quantity: z.number().nonnegative(),
  unitPrice: z.number().nonnegative(),
  amount: z.number().positive('请填写金额'),
  currency: z.string().min(1),
  occurredAt: z.string(),
  supplier: z.string(),
  categoryCode: z.string(),
  invoice: z.string(),
  extraOccurrenceMode: z.enum(['point', 'range']),
})

export type TaskFormErrors = Partial<Record<string, string>>

/**
 * 批量编辑：所有字段可选（保持不变），只校验跨字段一致性
 * 场景：BatchEditDialog onConfirm 前
 */
export const batchUpdateSchema = z
  .object({
    projectId: z.string().optional(),
    status: z.string().optional(),
    userId: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    workKindId: z.string().optional(),
    isNonProjectExpense: z.boolean().nullable().optional(),
  })
  .refine(
    (v) => !v.startDate || !v.endDate || v.startDate <= v.endDate,
    { message: '结束日期不能早于开始日期', path: ['endDate'] },
  )

/**
 * 单字段批量编辑：根据 field 决定必填规则
 * 场景：BulkEditValueDialog onConfirm 前
 */
export function validateBulkValue(field: string | null, value: string): string | null {
  if (!field) return null
  if (field === 'userId' && !value) return '请选择负责人'
  if ((field === 'startDate' || field === 'endDate') && !value) return '请选择日期'
  return null
}

export interface ValidationResult {
  ok: boolean
  errors: TaskFormErrors
}

/** 按类别选择 schema 并执行校验，返回 fieldName→message 的扁平错误 map */
export function validateTaskForm(
  data: Record<string, unknown>,
  category: TaskCategory,
): ValidationResult {
  let schema: z.ZodTypeAny
  switch (category) {
    case 'Outsource':
      schema = outsourceSchema
      break
    case 'General':
      schema = internalSchema
      break
    case 'Extra':
      schema = extraSchema
      break
    case 'Production':
    default:
      schema = productionSchema
      break
  }
  const result = schema.safeParse(data)
  if (result.success) return { ok: true, errors: {} }
  const errors: TaskFormErrors = {}
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? '')
    if (key && !errors[key]) errors[key] = issue.message
  }
  return { ok: false, errors }
}
