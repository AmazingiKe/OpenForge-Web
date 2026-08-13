/**
 * 通用多/单选弹窗 (MultiSelectDialog)
 *
 * 职责: 提供通用列表选择弹窗，支持搜索、树形分组、全选、单/多选模式
 * 场景: pipeline steps / 用户 / 项目 / 上级环节等任何"从清单中选 N 项"的场景
 * 可替换性: 通过 singleSelect 参数切换单/多选，避免再造 SingleSelectDialog；
 *           列表项形态由 MultiSelectItem 描述，外部传任意业务对象先 map 即可
 *
 * ─── 输入参数 (Props) ──────────────────────────────────────────────────────
 *   isOpen            boolean              弹窗是否展开
 *   title             string               弹窗标题（左上角）
 *   items             MultiSelectItem[]    候选项扁平列表（含树形 parentId 即可自动按层级渲染）
 *   selectedIds       string[]             已选项 id 数组（单选模式长度恒为 0 或 1）
 *   searchPlaceholder string?              搜索框占位文案，默认 "搜索..."
 *   emptyText         string?              空列表时的文案，默认 "暂无数据"
 *   singleSelect      boolean?             单选模式：隐藏「全选」按钮、点击列表项仅选中、
 *                                          再次点击同一项视为清空；关闭仍需点「确认选择」。
 *                                          默认 false（多选）
 *   allowSelectGroup  boolean?             允许选中分组节点（isGroup === true 的项）；打开后
 *                                          分组显示勾选框 + 计入「全选」统计。默认 false（分组仅作视觉容器）
 *
 * ─── 输出回调 (Callbacks) ──────────────────────────────────────────────────
 *   onChange(ids)     选中变更时触发；调用方需用此更新自己的 selectedIds 状态
 *   onConfirm()       用户点击「确认选择」按钮时触发；调用方通常在此关闭弹窗、消费选择结果
 *   onClose()         用户点击「取消」/ X / 遮罩外（如有）时触发；调用方负责关闭弹窗
 *
 * ─── MultiSelectItem 形态 ──────────────────────────────────────────────────
 *   id (必填)         唯一标识
 *   name (必填)       显示名
 *   code?             右侧灰色 code 徽标
 *   color?            左侧圆点颜色
 *   parentId?         有值则视为子节点，自动缩进 + 树连线
 *   isGroup?          分组节点：不可勾选、字体加粗
 *   isActive?         为 false 时灰显且不可选
 *   sort?             同级排序权重（越小越前）
 */

import React, { useState, useMemo } from 'react';
import { X, Search, CheckSquare, Square, Layers } from 'lucide-react';

export interface MultiSelectItem {
  id: string;
  name: string;
  code?: string;
  isGroup?: boolean;
  parentId?: string | null;
  color?: string;
  isActive?: boolean;
  sort?: number;
}

/**
 * 将扁平列表按树形顺序重排：根节点按 sort 排序，子节点紧跟父节点
 * 支持最多两层树（根 → 子），与现有渲染逻辑一致
 */
export function toTreeOrder(items: MultiSelectItem[]): MultiSelectItem[] {
  const bySort = (a: MultiSelectItem, b: MultiSelectItem) =>
    (a.sort ?? 9999) - (b.sort ?? 9999);

  const roots = items.filter((i) => !i.parentId).sort(bySort);
  const childrenByParent = new Map<string, MultiSelectItem[]>();
  for (const item of items) {
    if (item.parentId) {
      const list = childrenByParent.get(item.parentId) ?? [];
      list.push(item);
      childrenByParent.set(item.parentId, list);
    }
  }
  for (const list of childrenByParent.values()) list.sort(bySort);

  const result: MultiSelectItem[] = [];
  for (const root of roots) {
    result.push(root);
    result.push(...(childrenByParent.get(root.id) ?? []));
  }
  return result;
}

interface MultiSelectDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  items: MultiSelectItem[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  onConfirm: () => void;
  searchPlaceholder?: string;
  emptyText?: string;
  /** 单选模式：点击列表项仅选中（不关闭），隐藏「全选」按钮，再次点击同一项视为清空。默认 false（多选） */
  singleSelect?: boolean;
  /** 允许选中分组节点（isGroup === true 的项）。默认 false：分组仅作为视觉容器不可选 */
  allowSelectGroup?: boolean;
}

export const MultiSelectDialog: React.FC<MultiSelectDialogProps> = ({
  isOpen,
  onClose,
  title,
  items,
  selectedIds,
  onChange,
  onConfirm,
  searchPlaceholder = '搜索...',
  emptyText = '暂无数据',
  singleSelect = false,
  allowSelectGroup = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');

  // 按树形顺序排列：根节点 → 子节点，各自按 sort 排序
  const sortedItems = useMemo(() => toTreeOrder(items), [items]);

  // 过滤项目：搜索时保留匹配子项的父分组，避免子项"孤立"显示
  const filteredItems = useMemo(() => {
    if (!searchTerm.trim()) return sortedItems;
    const term = searchTerm.toLowerCase();

    // 先找出所有匹配的叶子项 ID
    const matchedIds = new Set(
      sortedItems
        .filter(
          (item) =>
            item.name.toLowerCase().includes(term) ||
            item.code?.toLowerCase().includes(term)
        )
        .map((item) => item.id)
    );

    // 收集匹配项的所有祖先 ID
    const ancestorIds = new Set<string>();
    for (const item of sortedItems) {
      if (matchedIds.has(item.id) && item.parentId) {
        ancestorIds.add(item.parentId);
      }
    }

    return items.filter((item) => matchedIds.has(item.id) || ancestorIds.has(item.id));
  }, [items, searchTerm]);

  // 可选择的项目（默认排除分组节点和未启用项；allowSelectGroup 开启后分组也计入）
  const selectableItems = useMemo(
    () => filteredItems.filter((item) => (allowSelectGroup || !item.isGroup) && item.isActive !== false),
    [filteredItems, allowSelectGroup]
  );

  // 全选/取消全选
  const handleToggleAll = () => {
    if (selectedIds.length === selectableItems.length) {
      onChange([]);
    } else {
      onChange(selectableItems.map((item) => item.id));
    }
  };

  // 切换单个项目
  const handleToggleItem = (id: string) => {
    if (singleSelect) {
      // 单选：再次点击当前选中项 → 清空；否则替换为新选中项。等用户点底部「确认选择」才关闭
      const next = selectedIds.includes(id) ? [] : [id];
      onChange(next);
      return;
    }
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((selectedId) => selectedId !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const isAllSelected = selectableItems.length > 0 && selectedIds.length === selectableItems.length;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-[400px] overflow-hidden animate-in fade-in zoom-in duration-200 flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center bg-gray-50 dark:bg-gray-800/50 shrink-0">
          <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2 text-sm">
            <Layers size={16} />
            {title}
          </h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Search Bar */}
        <div className="px-4 py-2 border-b border-gray-100 dark:border-gray-700 shrink-0">
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500/20 transition-all dark:text-white placeholder-gray-400"
            />
          </div>
        </div>

        {/* Stats & Toggle All（单选模式下隐藏「全选」） */}
        <div className="px-4 py-2 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between shrink-0">
          <span className="text-[10px] text-gray-500 dark:text-gray-400">
            {singleSelect ? (
              <>
                {selectedIds.length > 0 ? (
                  <>
                    已选 <span className="font-bold text-gray-900 dark:text-white">1</span> / {selectableItems.length} 项
                  </>
                ) : (
                  <>未选择 · 共 {selectableItems.length} 项</>
                )}
              </>
            ) : (
              <>
                已选择 <span className="font-bold text-gray-900 dark:text-white">{selectedIds.length}</span> / {selectableItems.length} 项
              </>
            )}
          </span>
          {!singleSelect && (
            <button
              onClick={handleToggleAll}
              className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded transition-colors"
            >
              {isAllSelected ? (
                <>
                  <CheckSquare size={12} />
                  取消全选
                </>
              ) : (
                <>
                  <Square size={12} />
                  全选
                </>
              )}
            </button>
          )}
        </div>

        {/* Content */}
        <div className="p-4 overflow-y-auto custom-scrollbar flex-1">
          {filteredItems.length === 0 ? (
            <div className="text-center py-12 text-gray-400 dark:text-gray-500">
              <Layers size={48} className="mx-auto mb-3 opacity-30" />
              <p className="text-sm">{emptyText}</p>
            </div>
          ) : (
            <div className="space-y-1 relative">
              {filteredItems.map((item, index) => {
                const isSelected = selectedIds.includes(item.id);
                const isGroup = item.isGroup;
                const isChild = !isGroup && item.parentId;
                const isDisabled = item.isActive === false;

                // 检查前一个项目，判断是否是第一个子项
                const prevItem = index > 0 ? filteredItems[index - 1] : null;
                const isFirstChild = isChild && (!prevItem || prevItem.isGroup || !prevItem.parentId);

                // 检查是否是最后一个子项
                const nextItem = filteredItems[index + 1];
                const isLastChild = isChild && (!nextItem || nextItem.isGroup || !nextItem.parentId);

                return (
                  <div key={item.id} className="relative">
                    {/* 树形连接线 - 贝塞尔曲线效果 */}
                    {isChild && (
                      <div className="absolute left-3 top-0 bottom-0 pointer-events-none" style={{ width: '12px' }}>
                        <svg
                          width="12"
                          height="100%"
                          viewBox="0 0 12 40"
                          preserveAspectRatio="none"
                          className="absolute top-0 left-0"
                        >
                          {/* 垂直线 - 从顶部延伸到中点 */}
                          {!isFirstChild && (
                            <line
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="20"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              className="text-gray-300 dark:text-gray-600"
                            />
                          )}

                          {/* 贝塞尔曲线 - 从垂直线平滑转向水平 */}
                          <path
                            d="M 0 20 C 0 20, 0 20, 4 20 C 8 20, 10 20, 12 20"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            className="text-gray-300 dark:text-gray-600"
                          />

                          {/* 垂直线 - 从中点延伸到底部 */}
                          {!isLastChild && (
                            <line
                              x1="0"
                              y1="20"
                              x2="0"
                              y2="40"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              className="text-gray-300 dark:text-gray-600"
                            />
                          )}
                        </svg>
                      </div>
                    )}

                    {/* 当前项是否可被选择：分组项默认不可选，allowSelectGroup 打开后即可 */}
                    {(() => {
                      const canSelect = (allowSelectGroup || !isGroup) && !isDisabled;
                      return (
                    <div
                      onClick={() => canSelect && handleToggleItem(item.id)}
                      className={`
                        flex items-center gap-2 p-2 rounded-lg border transition-all
                        ${isChild ? 'ml-6' : ''}
                        ${!canSelect && isGroup
                          ? 'bg-gray-100 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700 cursor-default'
                          : isDisabled
                          ? 'bg-gray-50 dark:bg-gray-900/30 border-gray-100 dark:border-gray-800 cursor-not-allowed opacity-50'
                          : isSelected
                          ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 cursor-pointer'
                          : isGroup
                          ? 'bg-gray-50 dark:bg-gray-800/30 border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-700 cursor-pointer'
                          : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-700 cursor-pointer'
                        }
                      `}
                    >
                      {/* Checkbox - 可选项才显示（分组默认不显示，allowSelectGroup 打开后分组也显示） */}
                      {canSelect && (
                        <div className="shrink-0">
                          {isSelected ? (
                            <CheckSquare size={14} className="text-blue-600 dark:text-blue-400" />
                          ) : (
                            <Square size={14} className="text-gray-400 dark:text-gray-500" />
                          )}
                        </div>
                      )}
                      {!canSelect && isDisabled && (
                        <div className="shrink-0">
                          <div className="w-3.5 h-3.5 rounded border-2 border-gray-300 dark:border-gray-600 bg-gray-100 dark:bg-gray-800" />
                        </div>
                      )}

                      {/* Color Indicator */}
                      {item.color && (
                        <div
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                      )}

                      {/* Content */}
                      <div className="flex-1 min-w-0 flex items-center gap-2">
                        <span className={`truncate ${isGroup ? 'font-bold text-gray-900 dark:text-white text-xs' : 'font-medium text-gray-800 dark:text-gray-200 text-xs'}`}>
                          {item.name}
                        </span>
                        {item.code && (
                          <span className="text-[10px] text-gray-500 dark:text-gray-400 font-mono bg-gray-100 dark:bg-gray-800 px-1 rounded shrink-0">
                            {item.code}
                          </span>
                        )}
                      </div>
                    </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex gap-3 shrink-0">
          <button
            onClick={onClose}
            className="flex-1 py-2 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 font-bold text-xs transition-colors"
          >
            取消
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-2 rounded-lg font-bold text-xs text-white bg-black dark:bg-white dark:text-black hover:opacity-90 transition-all shadow-lg"
          >
            确认选择 ({selectedIds.length})
          </button>
        </div>
      </div>
    </div>
  );
};
