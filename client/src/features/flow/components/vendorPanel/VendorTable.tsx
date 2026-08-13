/**
 * VendorPanel 表格组件
 * 职责：用 @tanstack/react-table 的 headless API 渲染外包流水表
 * 场景：
 *   - 列定义集中化（columns），后续若需虚拟滚动/列固定/排序，只增不改
 *   - 分组（STUDIO / ONSITE）由外层手写控制，TanStack 仅接管行渲染
 * 可替换性：列定义可独立扩展；如未来切换分组策略，仅替换 useMemo(groups)
 */
import React, { useMemo } from 'react'
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  createColumnHelper,
  type ColumnDef,
} from '@tanstack/react-table'
import {
  LayoutTemplate, Layers, Briefcase, Hash, Tag,
  CircleDollarSign, FileText, Settings, ChevronRight,
  ChevronDown, User as UserIcon, Building2, Trash2
} from 'lucide-react'
import { getBadgeProps } from '@/shared/utils/colorUtils'
import type { WorkUnitView, OutsourceDetail, WorkUnit, BasicCategory, OutsourceCategory, Vendor } from '@/shared/types'
import type { GroupedTasks, OutsourceCategoryInfo } from './types'
import {
  DebouncedNameInput,
  DebouncedNoteInput,
  QuantityInput,
  PriceInput,
  VendorSelect,
  StageSelect,
} from './components'

interface VendorTableProps {
  groupedTasks: GroupedTasks
  collapsedGroups: Set<string>
  onToggleGroup: (group: string) => void
  onUpdateUnitField: (id: string, field: keyof WorkUnit, value: unknown) => void
  onUpdateDetailField: (unitId: string, field: keyof OutsourceDetail, value: unknown) => void
  onDeleteClick: (id: string) => void
  getOutsourceCategoryInfo: (categoryId: string) => OutsourceCategoryInfo
  filterVendorsByCategory: (taskCategoryKey: string | null, currentVendorId: string) => Vendor[]
  filteredOutsourceCategories: OutsourceCategory[]
  vendorTypeCategories: BasicCategory[]
}

/** 表格内部行元数据：将业务回调注入 meta 由 cell 渲染器消费，避免每行闭包 */
interface TableMeta {
  onUpdateUnitField: VendorTableProps['onUpdateUnitField']
  onUpdateDetailField: VendorTableProps['onUpdateDetailField']
  onDeleteClick: VendorTableProps['onDeleteClick']
  getOutsourceCategoryInfo: VendorTableProps['getOutsourceCategoryInfo']
  filterVendorsByCategory: VendorTableProps['filterVendorsByCategory']
  filteredOutsourceCategories: OutsourceCategory[]
  vendorTypeCategories: BasicCategory[]
}

const columnHelper = createColumnHelper<WorkUnitView>()

/** 列定义集中：所有列在这里声明，迁到 TanStack Table 的核心收益 */
const columns: ColumnDef<WorkUnitView, unknown>[] = [
  columnHelper.display({
    id: 'name',
    header: () => (
      <div className="flex items-center justify-center gap-1.5">
        <LayoutTemplate size={12} className="text-text-muted" />
        流水名称
      </div>
    ),
    cell: ({ row, table }) => {
      const meta = table.options.meta as TableMeta
      const r = row.original.unit
      return (
        <div className="mt-1 flex justify-center">
          <DebouncedNameInput
            value={r.name || ''}
            onChange={(val) => meta.onUpdateUnitField(r.id, 'name', val)}
            rowId={r.id}
          />
        </div>
      )
    },
    meta: { className: 'w-[15%] min-w-[150px] text-center' },
  }),
  columnHelper.display({
    id: 'stage',
    header: () => (
      <div className="flex items-center justify-center gap-1.5">
        <Layers size={12} className="text-text-muted" />
        制作环节
      </div>
    ),
    cell: ({ row, table }) => {
      const meta = table.options.meta as TableMeta
      const r = row.original.unit
      const detail = row.original.detail as OutsourceDetail
      const stageIds = Array.isArray(detail?.outsourceCategoryId)
        ? detail.outsourceCategoryId
        : detail?.outsourceCategoryId
          ? [detail.outsourceCategoryId]
          : []
      const stageInfoList = stageIds
        .map((id) => meta.getOutsourceCategoryInfo(id))
        .filter(Boolean)
      return (
        <div className="flex flex-wrap gap-1.5 items-center justify-center mt-1">
          {stageInfoList.map((info, idx) => {
            const badgeStyle = getBadgeProps(info.color)
            return (
              <span
                key={stageIds[idx]}
                className="inline-flex items-center px-2.5 py-1 rounded-md text-[12px] border shadow-sm"
                style={{
                  backgroundColor: badgeStyle.backgroundColor,
                  color: '#111827',
                  borderColor: badgeStyle.borderColor,
                }}
                title={`${info.categoryLabel} / ${info.label}`}
              >
                {info.label}
              </span>
            )
          })}
          <StageSelect
            selectedStageIds={stageIds}
            onSelect={(sids) =>
              meta.onUpdateDetailField(r.id, 'outsourceCategoryId', sids)
            }
            categories={meta.filteredOutsourceCategories}
          />
        </div>
      )
    },
    meta: { className: 'w-[18%] min-w-[180px] text-center' },
  }),
  columnHelper.display({
    id: 'vendor',
    header: () => (
      <div className="flex items-center justify-center gap-1.5">
        <Briefcase size={12} className="text-text-muted" />
        执行方
      </div>
    ),
    cell: ({ row, table }) => {
      const meta = table.options.meta as TableMeta
      const r = row.original.unit
      const detail = row.original.detail as OutsourceDetail
      const stageIds = Array.isArray(detail?.outsourceCategoryId)
        ? detail.outsourceCategoryId
        : detail?.outsourceCategoryId
          ? [detail.outsourceCategoryId]
          : []
      const firstInfo = stageIds.length
        ? meta.getOutsourceCategoryInfo(stageIds[0])
        : null
      const taskCategoryKey = firstInfo?.categoryKey ?? null
      const filteredVendors = meta.filterVendorsByCategory(
        taskCategoryKey,
        detail?.vendorId || '',
      )
      return (
        <div className="space-y-1">
          <VendorSelect
            vendors={filteredVendors}
            selectedVendorId={detail?.vendorId || ''}
            onChange={(newId) =>
              meta.onUpdateDetailField(r.id, 'vendorId', newId)
            }
            vendorTypeCategories={meta.vendorTypeCategories}
          />
        </div>
      )
    },
    meta: { className: 'w-[15%] min-w-[180px]' },
  }),
  columnHelper.display({
    id: 'quantity',
    header: () => (
      <div className="flex items-center justify-center gap-1.5">
        <Hash size={12} className="text-text-muted" />
        数量
      </div>
    ),
    cell: ({ row, table }) => {
      const meta = table.options.meta as TableMeta
      const r = row.original.unit
      const detail = row.original.detail as OutsourceDetail
      return (
        <div className="flex justify-center">
          <QuantityInput
            value={detail?.quantity || 0}
            onChange={(val) => meta.onUpdateDetailField(r.id, 'quantity', val)}
          />
        </div>
      )
    },
    meta: { className: 'w-[80px] text-center' },
  }),
  columnHelper.display({
    id: 'unitPrice',
    header: () => (
      <div className="flex items-center justify-center gap-1.5">
        <Tag size={12} className="text-text-muted" />
        单价
      </div>
    ),
    cell: ({ row, table }) => {
      const meta = table.options.meta as TableMeta
      const r = row.original.unit
      const detail = row.original.detail as OutsourceDetail
      return (
        <div className="flex justify-center">
          <PriceInput
            value={detail?.unitPrice || 0}
            onChange={(val) => meta.onUpdateDetailField(r.id, 'unitPrice', val)}
          />
        </div>
      )
    },
    meta: { className: 'w-[100px] text-center' },
  }),
  columnHelper.display({
    id: 'total',
    header: () => (
      <div className="flex items-center justify-center gap-1.5">
        <CircleDollarSign size={12} className="text-text-muted" />
        总价
      </div>
    ),
    cell: ({ row }) => {
      const detail = row.original.detail as OutsourceDetail
      const total = (detail?.quantity || 0) * (detail?.unitPrice || 0)
      return (
        <div className="font-mono font-bold text-text-base text-center">
          ¥{total.toLocaleString()}
        </div>
      )
    },
    meta: { className: 'w-[110px] text-center' },
  }),
  columnHelper.display({
    id: 'note',
    header: () => (
      <div className="flex items-center justify-center gap-1.5">
        <FileText size={12} className="text-text-muted" />
        备注
      </div>
    ),
    cell: ({ row, table }) => {
      const meta = table.options.meta as TableMeta
      const r = row.original.unit
      return (
        <DebouncedNoteInput
          value={r.note || ''}
          onChange={(val) => meta.onUpdateUnitField(r.id, 'note', val)}
          rowId={r.id}
        />
      )
    },
    meta: { className: '' },
  }),
  columnHelper.display({
    id: 'actions',
    header: () => (
      <div className="flex items-center justify-center gap-1.5">
        <Settings size={12} className="text-text-muted" />
        操作
      </div>
    ),
    cell: ({ row, table }) => {
      const meta = table.options.meta as TableMeta
      const r = row.original.unit
      return (
        <div className="text-center">
          <button
            onClick={() => meta.onDeleteClick(r.id)}
            className="p-2 text-text-muted hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
            title="删除"
          >
            <Trash2 size={16} />
          </button>
        </div>
      )
    },
    meta: { className: 'w-[80px] text-center' },
  }),
]

const HEADER_CLASSES =
  'px-4 py-3 font-bold text-text-muted text-[12px] uppercase tracking-wider'

export function VendorTable({
  groupedTasks,
  collapsedGroups,
  onToggleGroup,
  onUpdateUnitField,
  onUpdateDetailField,
  onDeleteClick,
  getOutsourceCategoryInfo,
  filterVendorsByCategory,
  filteredOutsourceCategories,
  vendorTypeCategories,
}: VendorTableProps) {
  const flatTasks = useMemo(
    () => Object.values(groupedTasks).flat(),
    [groupedTasks],
  )

  const meta = useMemo<TableMeta>(
    () => ({
      onUpdateUnitField,
      onUpdateDetailField,
      onDeleteClick,
      getOutsourceCategoryInfo,
      filterVendorsByCategory,
      filteredOutsourceCategories,
      vendorTypeCategories,
    }),
    [
      onUpdateUnitField,
      onUpdateDetailField,
      onDeleteClick,
      getOutsourceCategoryInfo,
      filterVendorsByCategory,
      filteredOutsourceCategories,
      vendorTypeCategories,
    ],
  )

  // TanStack Table 实例：所有任务扁平传入，再按分组在 render 中过滤
  const table = useReactTable<WorkUnitView>({
    data: flatTasks,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.unit.id,
    meta,
  })

  // 注意：table 引用稳定，但 getRowModel() 每次返回最新 rows；
  // 直接在 render 中查询 table.getRow(id)，比 useMemo([table]) 安全（后者只跑一次）
  const tableRows = table.getRowModel().rows
  const rowsById = useMemo(() => {
    const m = new Map<string, typeof tableRows[number]>()
    for (const r of tableRows) m.set(r.id, r)
    return m
  }, [tableRows])

  return (
    <div className="flex-1 overflow-auto bg-gray-50/10">
      <div className="w-full h-full px-6 py-6">
        <div className="w-full bg-surface-elevated rounded-2xl border border-surface-border shadow-sm">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="bg-surface-base border-b border-surface-border sticky top-0 z-10 rounded-t-2xl">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header, idx) => {
                    const cm = (header.column.columnDef.meta ?? {}) as { className?: string }
                    const roundCls =
                      idx === 0
                        ? 'first:rounded-tl-2xl'
                        : idx === headerGroup.headers.length - 1
                          ? 'last:rounded-tr-2xl'
                          : ''
                    return (
                      <th
                        key={header.id}
                        className={`${HEADER_CLASSES} ${cm.className ?? ''} ${roundCls}`}
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                      </th>
                    )
                  })}
                </tr>
              ))}
            </thead>

            <tbody className="divide-y divide-surface-border bg-surface-elevated">
              {(['STUDIO', 'ONSITE'] as const).map((type) => {
                const tasks = groupedTasks[type]
                if (tasks.length === 0) return null
                const isCollapsed = collapsedGroups.has(type)

                return (
                  <React.Fragment key={type}>
                    <tr
                      className="bg-surface-base/50 cursor-pointer hover:bg-surface-base transition-colors select-none border-t border-surface-border"
                      onClick={() => onToggleGroup(type)}
                    >
                      <td
                        colSpan={columns.length}
                        className="px-4 py-2 text-[10px] font-bold text-text-muted uppercase tracking-widest text-center"
                      >
                        <div className="flex items-center justify-center gap-2">
                          {isCollapsed ? (
                            <ChevronRight size={14} className="text-text-muted" />
                          ) : (
                            <ChevronDown size={14} className="text-text-muted" />
                          )}
                          {type === 'ONSITE' ? (
                            <UserIcon size={12} />
                          ) : (
                            <Building2 size={12} />
                          )}
                          {type === 'ONSITE' ? '驻场/个人' : '制作公司'}
                          <span className="text-text-muted font-normal">
                            ({tasks.length})
                          </span>
                        </div>
                      </td>
                    </tr>

                    {!isCollapsed &&
                      tasks.map((view) => {
                        const row = rowsById.get(view.unit.id)
                        if (!row) return null
                        return (
                          <tr
                            key={view.unit.id}
                            className="hover:bg-surface-base transition-colors group align-middle"
                          >
                            {row.getVisibleCells().map((cell) => {
                              const cm =
                                (cell.column.columnDef.meta ?? {}) as { className?: string }
                              return (
                                <td
                                  key={cell.id}
                                  className={`px-4 py-3 align-top ${cm.className ?? ''}`}
                                >
                                  {flexRender(
                                    cell.column.columnDef.cell,
                                    cell.getContext(),
                                  )}
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })}
                  </React.Fragment>
                )
              })}

              {flatTasks.length === 0 && (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-6 py-32 text-center text-text-muted"
                  >
                    <div className="flex flex-col items-center gap-4">
                      <div className="w-16 h-16 rounded-full bg-surface-base flex items-center justify-center">
                        <LayoutTemplate size={32} className="opacity-20" />
                      </div>
                      <div>
                        <p className="font-bold text-text-base">暂无外包流水记录</p>
                        <p className="text-xs mt-1">
                          选择左上方项目后点击"新增外包流水"开始录入
                        </p>
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
