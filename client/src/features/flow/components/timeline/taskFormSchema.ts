import { z } from 'zod'

/**
 * 时间条新建/编辑表单 Schema
 * 职责：单一来源的字段校验规则
 * 可替换性：业务规则集中此处；扩展字段仅改本文件 + 类型导出
 */
export const taskFormSchema = z.object({
  projectId: z.string().min(1, '请先选择项目'),
  workKindId: z.string().min(1, '请选择业务子类'),
  name: z
    .string()
    .trim()
    .min(1, '任务名称必填')
    .max(120, '任务名称不超过 120 字符'),
  code: z.string().trim().min(1, '任务编码必填'),
  startDate: z.string().min(1, '开始日期必填'),
  startHalfDay: z.enum(['AM', 'PM']),
  endDate: z.string().min(1, '结束日期必填'),
  endHalfDay: z.enum(['AM', 'PM']),
  status: z.string().min(1, '请选择状态'),
  collaboratorIds: z.array(z.string()),
}).refine((v) => {
  // 结束日期不得早于开始日期；同日时 PM ≥ AM
  if (!v.startDate || !v.endDate) return true
  if (v.endDate > v.startDate) return true
  if (v.endDate < v.startDate) return false
  // 同日：endHalfDay 不能早于 startHalfDay
  if (v.startHalfDay === 'PM' && v.endHalfDay === 'AM') return false
  return true
}, { message: '结束时间不能早于开始时间', path: ['endDate'] })

export type TaskFormValues = z.infer<typeof taskFormSchema>

export const createDefaultTaskFormValues = (
  projectId: string,
  defaultWorkKindId: string,
  defaultStatusId: string,
): TaskFormValues => ({
  projectId,
  workKindId: defaultWorkKindId,
  name: '',
  code: '',
  startDate: '',
  startHalfDay: 'AM',
  endDate: '',
  endHalfDay: 'PM',
  status: defaultStatusId,
  collaboratorIds: [],
})
