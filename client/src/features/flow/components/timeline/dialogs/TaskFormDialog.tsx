/**
 * 新建/编辑时间条对话框
 * 职责：内部用 React Hook Form + Zod 自治，对外仅暴露
 *       (isOpen, mode, initialValues, onSubmit, onClose) 风格
 * 可替换性：字段规则集中在 taskFormSchema.ts
 */
import React, { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CalendarPlus, Edit3, X, ChevronDown, Check } from 'lucide-react'
import type { WorkKindCategory } from '@/shared/types'
import { TaskSearchSelect } from '../../QuotationList/TaskSearchSelect'
import { DateRangeFieldWithHalfDay } from '@/shared/components/date/DateRangeFieldWithHalfDay'
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors'
import { taskFormSchema, type TaskFormValues } from '../taskFormSchema'

export interface TaskFormDialogProps {
  isOpen: boolean
  mode: 'create' | 'edit'
  initialValues: TaskFormValues
  existingCodes: { code: string }[]
  workKindCategories: WorkKindCategory[]
  taskStatusCategories: { id: string; name: string; sort: number; color?: string }[]
  onClose: () => void
  onSubmit: (values: TaskFormValues) => void
}

interface SelectOption {
  id: string
  name: string
  color?: string
}

interface SelectGroup {
  id: string
  name: string
  options: SelectOption[]
}

/**
 * 通用下拉控件
 * 职责：纯展示+回调，不感知业务，使用 controlled value
 * 场景：当下拉项需要颜色色块和分组时复用
 */
function CustomSelect({
  value,
  onChange,
  placeholder,
  options,
  groups,
}: {
  value: string
  onChange: (val: string) => void
  placeholder: string
  options?: SelectOption[]
  groups?: SelectGroup[]
}) {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  let selectedItem: SelectOption | null = null
  if (options) {
    selectedItem = options.find((o) => o.id === value) ?? null
  } else if (groups) {
    for (const g of groups) {
      const found = g.options.find((o) => o.id === value)
      if (found) {
        selectedItem = found
        break
      }
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <div
        className={`w-full bg-surface-base border border-surface-border rounded-xl px-4 py-2.5 text-xs font-medium cursor-pointer transition-all flex items-center justify-between ${
          isOpen ? 'ring-2 ring-black/5 border-surface-border' : ''
        }`}
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="flex items-center gap-2 flex-1 overflow-hidden">
          {selectedItem ? (
            <>
              <div
                className="w-3 h-3 rounded-full shrink-0"
                style={{
                  backgroundColor:
                    selectedItem.color || DEFAULT_COLORS.categoryColor,
                }}
              />
              <span className="truncate">{selectedItem.name}</span>
            </>
          ) : (
            <span className="text-text-muted">{placeholder}</span>
          )}
        </div>
        <ChevronDown
          size={16}
          className={`text-gray-400 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </div>

      {isOpen && (
        <div className="absolute top-full left-0 w-full mt-1 bg-surface-elevated border border-surface-border rounded-xl shadow-xl max-h-60 overflow-y-auto z-[120] animate-in fade-in zoom-in-95 duration-100 custom-scrollbar text-xs">
          {options && (
            <div className="p-1">
              {options.map((opt) => (
                <div
                  key={opt.id}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                    value === opt.id ? 'bg-surface-base' : 'hover:bg-surface-base'
                  }`}
                  onClick={() => {
                    onChange(opt.id)
                    setIsOpen(false)
                  }}
                >
                  <div
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: opt.color || DEFAULT_COLORS.categoryColor,
                    }}
                  />
                  <span className="flex-1 truncate">{opt.name}</span>
                  {value === opt.id && <Check size={14} className="text-black" />}
                </div>
              ))}
            </div>
          )}

          {groups && (
            <div className="p-1">
              {groups.map((group) => (
                <div key={group.id} className="mb-1 last:mb-0">
                  <div className="px-3 py-1.5 text-xs font-bold text-text-muted uppercase tracking-wider sticky top-0 bg-surface-elevated/95 z-10">
                    {group.name}
                  </div>
                  {group.options.map((opt) => (
                    <div
                      key={opt.id}
                      className={`flex items-center gap-2 px-3 py-2 mx-1 rounded-lg cursor-pointer transition-colors ${
                        value === opt.id
                          ? 'bg-surface-base'
                          : 'hover:bg-surface-base'
                      }`}
                      onClick={() => {
                        onChange(opt.id)
                        setIsOpen(false)
                      }}
                    >
                      <div
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            opt.color || DEFAULT_COLORS.categoryColor,
                        }}
                      />
                      <span className="flex-1 truncate">
                        {opt.name || opt.id}
                      </span>
                      {value === opt.id && (
                        <Check size={14} className="text-black" />
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function TaskFormDialog({
  isOpen,
  mode,
  initialValues,
  existingCodes,
  workKindCategories,
  taskStatusCategories,
  onClose,
  onSubmit,
}: TaskFormDialogProps) {
  const {
    control,
    register,
    handleSubmit,
    setValue,
    getValues,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: initialValues,
    mode: 'onSubmit',
  })

  useEffect(() => {
    if (isOpen) reset(initialValues)
  }, [isOpen, initialValues, reset])

  // 业务子类分组（与旧实现一致）
  const workKindGroups = React.useMemo(() => {
    const groups = workKindCategories.filter((k) => k.isGroup)
    const children = workKindCategories.filter((k) => !k.isGroup)

    const isChildOf = (child: WorkKindCategory, group: WorkKindCategory) => {
      if (!group.id || !child) return false
      if (child.parentId === group.id) return true
      if (
        child.materializedPath &&
        child.materializedPath
          .toLowerCase()
          .includes(group.id.toLowerCase())
      )
        return true
      return false
    }

    return groups
      .map((group) => {
        const groupChildren = children.filter((c) => isChildOf(c, group))
        if (groupChildren.length === 0) return null
        return {
          id: group.id,
          name: `${group.name} (${groupChildren.length})`,
          options: groupChildren.map((c) => ({
            id: c.id,
            name: c.shortName || c.name || c.code,
            color: c.color,
          })),
        }
      })
      .filter(Boolean) as SelectGroup[]
  }, [workKindCategories])

  if (!isOpen) return null

  return createPortal(
    <div className="fixed inset-0 z-[110] bg-black/20 flex items-center justify-center p-4">
      <div className="bg-surface-elevated rounded-xl shadow-2xl w-full max-w-md animate-in fade-in zoom-in duration-200">
        <div className="px-5 py-4 border-b border-surface-border flex justify-between items-center bg-surface-base rounded-t-xl">
          <h3 className="font-bold text-text-base flex items-center gap-2">
            {mode === 'create' ? (
              <CalendarPlus size={18} />
            ) : (
              <Edit3 size={18} />
            )}
            {mode === 'create' ? '新建时间条' : '编辑时间条'}
          </h3>
          <button
            onClick={onClose}
            className="text-text-muted hover:text-text-secondary"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="p-5 space-y-4">
          {/* 任务名称 */}
          <div>
            <label className="block text-xs font-bold text-text-secondary uppercase mb-1.5">
              任务名称 *
            </label>
            <input
              type="text"
              {...register('name')}
              placeholder="输入任务名称..."
              className="w-full bg-surface-base border-none rounded-xl px-4 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-black/5"
              autoFocus
            />
            {errors.name && (
              <p className="text-xs text-red-500 mt-1">{errors.name.message}</p>
            )}
          </div>

          {/* 业务子类 */}
          <div>
            <label className="block text-xs font-bold text-text-secondary uppercase mb-1.5">
              业务子类 *
            </label>
            <Controller
              control={control}
              name="workKindId"
              render={({ field }) => (
                <CustomSelect
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="选择业务子类"
                  groups={workKindGroups}
                />
              )}
            />
            {errors.workKindId && (
              <p className="text-xs text-red-500 mt-1">
                {errors.workKindId.message}
              </p>
            )}
          </div>

          {/* 任务编码 */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase mb-1.5 flex justify-between">
              <span>任务编码 *</span>
              <span className="text-[10px] font-normal opacity-50">
                支持搜索现有编码
              </span>
            </label>
            <Controller
              control={control}
              name="code"
              render={({ field }) => (
                <TaskSearchSelect
                  existingCodes={existingCodes}
                  selectedCode={field.value}
                  onChange={(code) => {
                    field.onChange(code)
                    // 初始录入时自动同步名称（用户已改过则保留）
                    const currentName = getValues('name')
                    if (!currentName) setValue('name', code)
                  }}
                />
              )}
            />
            {errors.code && (
              <p className="text-xs text-red-500 mt-1">{errors.code.message}</p>
            )}
          </div>

          {/* 时间范围（半天精度） */}
          <Controller
            control={control}
            name="startDate"
            render={() => (
              <Controller
                control={control}
                name="endDate"
                render={() => (
                  <div>
                    <DateRangeFieldWithHalfDay
                      value={{
                        start: getValues('startDate'),
                        startHalfDay: getValues('startHalfDay'),
                        end: getValues('endDate'),
                        endHalfDay: getValues('endHalfDay'),
                      }}
                      onChange={(range) => {
                        setValue('startDate', range.start, {
                          shouldValidate: true,
                        })
                        setValue('startHalfDay', range.startHalfDay)
                        setValue('endDate', range.end, {
                          shouldValidate: true,
                        })
                        setValue('endHalfDay', range.endHalfDay)
                      }}
                      label="时间范围 *"
                      startLabel="开始时间"
                      endLabel="结束时间"
                    />
                    {(errors.startDate || errors.endDate) && (
                      <p className="text-xs text-red-500 mt-1">
                        {errors.startDate?.message || errors.endDate?.message}
                      </p>
                    )}
                  </div>
                )}
              />
            )}
          />

          {/* 状态 */}
          <div>
            <label className="block text-xs font-bold text-text-secondary uppercase mb-1">
              状态
            </label>
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <CustomSelect
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="选择状态"
                  options={taskStatusCategories
                    .slice()
                    .sort((a, b) => a.sort - b.sort)
                    .map((s) => ({ id: s.id, name: s.name, color: s.color }))}
                />
              )}
            />
            {errors.status && (
              <p className="text-xs text-red-500 mt-1">
                {errors.status.message}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-black text-white rounded-xl py-3 font-bold text-sm hover:bg-gray-800 transition-all active:scale-[0.98] mt-2 shadow-lg shadow-black/10 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {mode === 'create' ? '确认排期并发布' : '保存修改'}
          </button>
        </form>
      </div>
    </div>,
    document.body,
  )
}
