/**
 * 项目创建/编辑对话框
 * 职责：内部用 React Hook Form + Zod 控制表单，对外仅暴露
 *       (initialValues, onSubmit, onCancel) 风格，调用方不再维护 formData state
 * 可替换性：字段规则集中在 projectFormSchema.ts；如需联动后端 schema，仅改 schema 文件
 */
import React, { useEffect } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Edit3, X, Users, User as UserIcon } from 'lucide-react'
import { UserSelect } from '@/shared/components/UserSelect'
import { DateField } from '@/shared/components/date'
import type { Project, User } from '@/shared/types'
import type { ProjectTypeCategory } from '@/shared/types/projectTypeCategories'
import { formatBudgetLabel } from '../utils'
import {
  projectFormSchema,
  type ProjectFormValues,
} from '../projectFormSchema'

interface ProjectFormDialogProps {
  isOpen: boolean
  editingProject: Project | null
  /** 初始值：创建态为默认值，编辑态从 Project 投影 */
  initialValues: ProjectFormValues
  users: User[]
  projectTypeCategories: ProjectTypeCategory[]
  onClose: () => void
  /** 提交（已通过 Zod 校验，可直接落库） */
  onSubmit: (values: ProjectFormValues) => void
}

export const ProjectFormDialog: React.FC<ProjectFormDialogProps> = ({
  isOpen,
  editingProject,
  initialValues,
  users,
  projectTypeCategories,
  onClose,
  onSubmit,
}) => {
  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: initialValues,
    mode: 'onSubmit',
  })

  // 打开 / 切换编辑对象时重置表单
  useEffect(() => {
    if (isOpen) reset(initialValues)
  }, [isOpen, initialValues, reset])

  if (!isOpen) return null

  const availableProjectTypeCategories = projectTypeCategories.filter(
    (item) => item.isActive,
  )

  const currentBudget = watch('budget')
  const currentHue = watch('hue')

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface-elevated rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in duration-300 flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-surface-border flex justify-between items-center bg-surface-base shrink-0">
          <h3 className="font-bold text-text-base flex items-center gap-2">
            {editingProject ? <Edit3 size={18} /> : <Plus size={18} />}
            {editingProject ? '编辑项目' : '创建新项目'}
          </h3>
          <button
            onClick={onClose}
            className="text-text-muted hover:text-text-secondary transition-colors"
          >
            <X size={20} />
          </button>
        </div>
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="p-6 space-y-5 overflow-y-auto custom-scrollbar"
        >
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2">
              <label className="block text-[10px] font-bold text-text-muted uppercase tracking-widest mb-1.5">
                项目名称 *
              </label>
              <input
                type="text"
                {...register('name')}
                className="w-full bg-surface-base border-none rounded-xl px-4 py-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-black/5 transition-all"
                placeholder="例如：王者荣耀春节CG"
              />
              {errors.name && (
                <p className="text-xs text-red-500 mt-1">{errors.name.message}</p>
              )}
            </div>
            <div>
              <label className="block text-[10px] font-bold text-text-muted uppercase tracking-widest mb-1.5">
                代号 Code *
              </label>
              <input
                type="text"
                {...register('code')}
                className="w-full bg-surface-base border-none rounded-xl px-4 py-2.5 text-sm font-mono outline-none focus:ring-2 focus:ring-black/5 transition-all"
                placeholder="HOK_CNY"
                disabled={!!editingProject}
              />
              {errors.code && (
                <p className="text-xs text-red-500 mt-1">{errors.code.message}</p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-bold text-text-muted uppercase tracking-widest mb-1.5">
                项目类型 *
              </label>
              <select
                {...register('projectTypeId')}
                className="w-full bg-surface-base border-none rounded-xl px-4 py-2.5 text-sm outline-none"
              >
                <option value="" disabled>
                  {availableProjectTypeCategories.length > 0
                    ? '请选择项目类型'
                    : '暂无可用项目类型'}
                </option>
                {availableProjectTypeCategories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              {errors.projectTypeId && (
                <p className="text-xs text-red-500 mt-1">
                  {errors.projectTypeId.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-[10px] font-bold text-text-muted uppercase tracking-widest mb-1.5">
                OA 审批号
              </label>
              <input
                type="text"
                {...register('oaCode')}
                className="w-full bg-surface-base border-none rounded-xl px-4 py-2.5 text-sm outline-none font-mono"
                placeholder="OA_202X_..."
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5 flex justify-between">
                <span>总预算 (Budget)</span>
                <span className="text-emerald-600 font-bold">
                  {formatBudgetLabel(currentBudget)}
                </span>
              </label>
              <Controller
                control={control}
                name="budget"
                render={({ field }) => (
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted font-mono text-xs">
                      ¥
                    </span>
                    <input
                      type="text"
                      value={field.value?.toLocaleString() || ''}
                      onChange={(e) => {
                        const cleanVal = e.target.value.replace(/,/g, '')
                        const num = parseInt(cleanVal, 10)
                        field.onChange(isNaN(num) ? 0 : num)
                      }}
                      className="w-full bg-surface-base border-none rounded-xl pl-7 pr-4 py-2.5 text-sm outline-none font-mono font-bold focus:ring-2 focus:ring-black/5"
                      placeholder="0"
                    />
                  </div>
                )}
              />
              {errors.budget && (
                <p className="text-xs text-red-500 mt-1">{errors.budget.message}</p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={control}
              name="startDate"
              render={({ field }) => (
                <DateField
                  label="立项日期 (Start)"
                  value={field.value || ''}
                  onChange={field.onChange}
                  error={errors.startDate?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="deliveryDate"
              render={({ field }) => (
                <DateField
                  label="交付日期 (End)"
                  value={field.value || ''}
                  onChange={field.onChange}
                  error={errors.deliveryDate?.message}
                />
              )}
            />
          </div>

          <div className="space-y-4">
            <Controller
              control={control}
              name="pmLeadIds"
              render={({ field }) => (
                <UserSelect
                  label="项目经理 (PM)"
                  users={users}
                  selectedIds={field.value || []}
                  onChange={field.onChange}
                  icon={<Users size={14} className="text-indigo-400" />}
                />
              )}
            />
            <Controller
              control={control}
              name="pdLeadIds"
              render={({ field }) => (
                <UserSelect
                  label="制作统筹 (PD)"
                  users={users}
                  selectedIds={field.value || []}
                  onChange={field.onChange}
                  icon={<UserIcon size={14} className="text-emerald-400" />}
                />
              )}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">
              主题色 (Theme Hue)
            </label>
            <Controller
              control={control}
              name="hue"
              render={({ field }) => (
                <div className="flex items-center gap-4 bg-surface-base p-3 rounded-2xl border-none">
                  <input
                    type="range"
                    min="0"
                    max="360"
                    value={field.value}
                    onChange={(e) => field.onChange(Number(e.target.value))}
                    className="flex-1 h-2 rounded-lg appearance-none cursor-pointer accent-black"
                    style={{
                      background:
                        'linear-gradient(to right, hsl(0,100%,50%), hsl(60,100%,50%), hsl(120,100%,50%), hsl(180,100%,50%), hsl(240,100%,50%), hsl(300,100%,50%), hsl(360,100%,50%))',
                    }}
                  />
                  <div
                    className="w-10 h-10 rounded-xl shadow-lg border-2 border-white"
                    style={{ backgroundColor: `hsl(${currentHue}, 70%, 50%)` }}
                  ></div>
                </div>
              )}
            />
          </div>
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-black text-white rounded-2xl py-4 font-bold hover:bg-gray-800 transition-all shadow-xl active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {editingProject ? '保存修改' : '立即创建项目'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
