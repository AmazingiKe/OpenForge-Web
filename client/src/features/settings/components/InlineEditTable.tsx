/**
 * 行内编辑表格组件
 * 职责: 统一的设置项列表展示，支持行内编辑、排序、状态切换
 * 可替换性: 可通过columns配置自定义列，支持树形结构展示
 */

import React from 'react';
import { Edit2, Trash2, Check, X } from 'lucide-react';
import { BaseItem, TreeItem, DESIGN_TOKENS } from '../types';
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors';

/** 获取徽章样式 */
function getBadgeStyle(color?: string): { style: React.CSSProperties; className: string } {
  if (color && color.startsWith('#')) {
    return {
      style: {
        backgroundColor: `${color}15`,
        color: color,
        borderColor: `${color}30`,
      },
      className: 'border',
    };
  }

  // 兼容颜色名称
  const colorMap: Record<string, string> = {
    gray: 'bg-gray-50 text-gray-700 border-gray-200',
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
    pink: 'bg-pink-50 text-pink-700 border-pink-200',
    red: 'bg-red-50 text-red-700 border-red-200',
    orange: 'bg-orange-50 text-orange-700 border-orange-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    cyan: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  };

  return {
    style: {},
    className: `border ${colorMap[color || 'gray'] || colorMap.gray}`,
  };
}

/** 列定义 */
export interface TableColumn<T extends BaseItem> {
  key: string;
  header: string;
  width?: string;
  align?: 'left' | 'center' | 'right';
  render: (item: T) => React.ReactNode;
}

export interface InlineEditTableProps<T extends BaseItem> {
  /** 数据列表 */
  items: T[];
  /** 加载状态 */
  loading?: boolean;
  /** 是否启用树形展示 */
  enableTree?: boolean;
  /** 列定义（可选，不传则用默认） */
  columns?: TableColumn<T>[];
  /** 自定义渲染名称列（用于树形缩进） */
  renderNameColumn?: (item: T) => React.ReactNode;
  /** 自定义空状态 */
  emptyState?: React.ReactNode;
  /** 行内编辑回调 */
  onInlineEdit?: (item: T, field: keyof T, value: any) => void;
  /** 内联更新回调（blur后提交） */
  onInlineUpdate?: (id: string, field: keyof T, value: any) => Promise<void>;
  /** 切换状态回调 */
  onToggleActive?: (item: T) => void;
  /** 编辑回调 */
  onEdit?: (item: T) => void;
  /** 删除确认ID */
  deleteConfirmId: string | null;
  /** 确认删除回调 */
  onConfirmDelete: (id: string) => void;
  /** 取消删除回调 */
  onCancelDelete: () => void;
  /** 执行删除回调 */
  onDelete: (id: string) => void;
}

export function InlineEditTable<T extends BaseItem>({
  items,
  loading = false,
  enableTree = false,
  columns,
  renderNameColumn,
  emptyState,
  onInlineEdit,
  onInlineUpdate,
  onToggleActive,
  onEdit,
  deleteConfirmId,
  onConfirmDelete,
  onCancelDelete,
  onDelete,
}: InlineEditTableProps<T>) {
  // 默认渲染名称列
  const defaultRenderNameColumn = (item: T) => {
    const badgeStyle = getBadgeStyle(item.color);
    const level = enableTree ? (item as unknown as TreeItem).level || 0 : 0;

    return (
      <div
        className="flex items-center gap-3"
        style={{ paddingLeft: level > 0 ? `${level * 24}px` : undefined }}
      >
        {level > 0 && <div className="w-4 h-px bg-gray-300 dark:bg-gray-600 shrink-0" />}
        <div
          className="w-2 h-2 rounded-full shrink-0 shadow-sm"
          style={{ backgroundColor: badgeStyle.style.color || item.color || DEFAULT_COLORS.itemColor }}
        />
        <div className="flex-1 min-w-0">
          <input
            className="font-medium text-gray-900 dark:text-white bg-transparent border-none p-0 focus:ring-0 focus:outline-none w-full hover:bg-black/5 dark:hover:bg-white/5 rounded px-1 -ml-1 transition-colors text-sm"
            value={item.name}
            onChange={(e) => onInlineEdit?.(item, 'name' as keyof T, e.target.value)}
            onBlur={(e) => onInlineUpdate?.(item.id, 'name' as keyof T, e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          {'code' in item && item.code && (
            <div className="text-xs text-gray-400 font-mono mt-0.5">{String(item.code)}</div>
          )}
        </div>
      </div>
    );
  };

  // 空状态
  const defaultEmptyState = (
    <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-8">
      <div className="w-16 h-16 bg-gray-50 dark:bg-gray-900 rounded-full flex items-center justify-center mb-4">
        <svg className="w-8 h-8 opacity-20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
        </svg>
      </div>
      <p>暂无数据</p>
    </div>
  );

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-12">
        <div className="w-8 h-8 border-2 border-gray-300 border-t-black rounded-full animate-spin" />
      </div>
    );
  }

  if (items.length === 0) {
    return emptyState || defaultEmptyState;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse table-fixed">
        <thead className={DESIGN_TOKENS.table.header}>
          <tr>
            <th className={`px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b ${DESIGN_TOKENS.table.border} w-[40%]`}>
              名称
            </th>
            <th className={`px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b ${DESIGN_TOKENS.table.border} w-[100px]`}>
              排序
            </th>
            <th className={`px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b ${DESIGN_TOKENS.table.border} w-[100px]`}>
              状态
            </th>
            <th className={`px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b ${DESIGN_TOKENS.table.border} text-right w-[140px]`}>
              操作
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
          {items.map((item) => (
            <TableRow
              key={item.id}
              item={item}
              enableTree={enableTree}
              renderNameColumn={renderNameColumn || defaultRenderNameColumn}
              onInlineEdit={onInlineEdit}
              onInlineUpdate={onInlineUpdate}
              onToggleActive={onToggleActive}
              onEdit={onEdit}
              deleteConfirmId={deleteConfirmId}
              onConfirmDelete={onConfirmDelete}
              onCancelDelete={onCancelDelete}
              onDelete={onDelete}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 表格行组件 */
interface TableRowProps<T extends BaseItem> {
  item: T;
  enableTree: boolean;
  renderNameColumn: (item: T) => React.ReactNode;
  onInlineEdit?: (item: T, field: keyof T, value: any) => void;
  onInlineUpdate?: (id: string, field: keyof T, value: any) => Promise<void>;
  onToggleActive?: (item: T) => void;
  onEdit?: (item: T) => void;
  deleteConfirmId: string | null;
  onConfirmDelete: (id: string) => void;
  onCancelDelete: () => void;
  onDelete: (id: string) => void;
}

function TableRow<T extends BaseItem>({
  item,
  enableTree,
  renderNameColumn,
  onInlineUpdate,
  onToggleActive,
  onEdit,
  deleteConfirmId,
  onConfirmDelete,
  onCancelDelete,
  onDelete,
}: TableRowProps<T>) {
  const isDeleting = deleteConfirmId === item.id;

  return (
    <tr className="hover:bg-gray-50/30 dark:hover:bg-gray-800/30 transition-colors group">
      {/* 名称列 */}
      <td className="px-6 py-4">{renderNameColumn(item)}</td>

      {/* 排序列 */}
      <td className="px-6 py-4">
        <input
          type="number"
          className="w-16 h-8 text-center font-mono text-sm font-bold text-gray-700 bg-gray-50/50 border border-transparent hover:border-gray-200 rounded-lg transition-all outline-none focus:bg-white focus:border-black focus:shadow-sm"
          value={item.sort}
          onChange={(e) => {
            // 本地更新，不触发父级回调
          }}
          onBlur={(e) =>
            onInlineUpdate?.(item.id, 'sort' as keyof T, parseInt(e.target.value) || 0)
          }
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </td>

      {/* 状态列 */}
      <td className="px-6 py-4">
        <button
          onClick={() => onToggleActive?.(item)}
          className={`flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full w-fit transition-all ${
            item.isActive
              ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 hover:bg-emerald-100'
              : 'text-gray-400 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200'
          }`}
        >
          {item.isActive ? <Check size={12} /> : <X size={12} />}
          {item.isActive ? '启用' : '停用'}
        </button>
      </td>

      {/* 操作列 */}
      <td className="px-6 py-4 text-right">
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={() => onEdit?.(item)}
            className="p-1.5 text-gray-400 hover:text-black dark:hover:text-white rounded transition-colors"
          >
            <Edit2 size={16} />
          </button>

          {isDeleting ? (
            <div className="flex items-center gap-2 animate-in fade-in slide-in-from-right-2 duration-200">
              <button
                onClick={() => onConfirmDelete(item.id)}
                className="text-xs bg-red-600 text-white px-2 py-1 rounded hover:bg-red-700"
              >
                确认
              </button>
              <button
                onClick={onCancelDelete}
                className="text-xs bg-gray-200 text-gray-600 px-2 py-1 rounded hover:bg-gray-300"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              onClick={() => onDelete(item.id)}
              className="p-1.5 text-gray-400 hover:text-red-600 rounded transition-colors"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
