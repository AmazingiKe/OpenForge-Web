import { z } from 'zod'

/**
 * 项目创建/编辑表单 Schema
 * 职责：单一来源的字段校验规则，前端 Zod ⇄ 后端 Pydantic 命名对齐
 * 可替换性：若后端 schema 变化，仅改此文件 + 类型导出
 */
export const projectFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, '项目名称必填')
    .max(80, '项目名称不超过 80 字符'),
  code: z
    .string()
    .trim()
    .min(1, '代号必填')
    .max(32, '代号不超过 32 字符')
    .regex(/^[A-Za-z0-9_]+$/, '代号仅允许英文、数字、下划线'),
  projectTypeId: z.string().min(1, '请选择项目类型'),
  oaCode: z.string().trim().max(64),
  budget: z
    .number({ message: '预算需为数字' })
    .int('预算必须为整数')
    .nonnegative('预算不能为负'),
  startDate: z.string(),
  deliveryDate: z.string(),
  pmLeadIds: z.array(z.string()),
  pdLeadIds: z.array(z.string()),
  /** 主题色 Hue：0-360 区间 */
  hue: z.number().int().min(0).max(360),
})

export type ProjectFormValues = z.infer<typeof projectFormSchema>

/** 创建态默认值 */
export const createDefaultProjectFormValues = (
  defaultProjectTypeId: string,
  defaultHue: number,
): ProjectFormValues => ({
  name: '',
  code: '',
  projectTypeId: defaultProjectTypeId,
  oaCode: '',
  budget: 0,
  startDate: '',
  deliveryDate: '',
  pmLeadIds: [],
  pdLeadIds: [],
  hue: defaultHue,
})
