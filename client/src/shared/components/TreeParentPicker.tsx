/**
 * TreeParentPicker - 树形「父级」选择按钮
 *
 * 职责: 在表单中选择树形节点的父级。复用 MultiSelectDialog 的单选 + 分组可选模式，
 *       自动屏蔽自身及所有后代防止循环依赖。本组件仅提供"触发按钮 + 状态/格式适配"，
 *       搜索、勾选、确认等弹窗内交互全部由 MultiSelectDialog 承担。
 * 场景: 设置面板里所有"树形分类的上级 X"字段（项目流程环节、外包分类、部门等）
 * 可替换性: 文案 (title / placeholder) 全部通过 prop 注入；items 直接接受 MultiSelectItem
 *           兼容的扁平节点列表，不绑定任何业务领域类型。
 *
 * ─── 输入参数 (Props) ──────────────────────────────────────────────────────
 *   items             MultiSelectItem[]    候选节点扁平列表（用 parentId 表达层级即可）
 *   value             string | null        当前已选父级 id；null = 顶级
 *   editingItemId     string?              编辑中节点的 id；用于排除自身 + 自己的子孙
 *   title             string?              弹窗标题，默认 "选择上级"
 *   placeholder       string?              未选父级时按钮显示的占位文案，默认 "（无 - 顶级）"
 *   searchPlaceholder string?              搜索框占位，默认 "搜索名称或编码..."
 *   emptyText         string?              空列表文案，默认 "暂无可选项"
 *
 * ─── 输出回调 (Callbacks) ──────────────────────────────────────────────────
 *   onChange(parentId)  父级变更时触发；parentId === null 表示设为顶级
 */

import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { MultiSelectDialog } from './MultiSelectDialog';
import type { MultiSelectItem } from './MultiSelectDialog';

interface TreeParentPickerProps {
  items: MultiSelectItem[];
  value: string | null;
  onChange: (parentId: string | null) => void;
  editingItemId?: string;
  title?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
}

export const TreeParentPicker: React.FC<TreeParentPickerProps> = ({
  items,
  value,
  onChange,
  editingItemId,
  title = '选择上级',
  placeholder = '（无 - 顶级）',
  searchPlaceholder = '搜索名称或编码...',
  emptyText = '暂无可选项',
}) => {
  const [isOpen, setIsOpen] = useState(false);

  // BFS 收集"自身 + 所有后代"，作为不可选父级集合 → 杜绝循环依赖
  const excludedIds = useMemo(() => {
    const ids = new Set<string>();
    if (!editingItemId) return ids;
    ids.add(editingItemId);
    const queue: string[] = [editingItemId];
    while (queue.length) {
      const pid = queue.shift()!;
      for (const it of items) {
        if (it.parentId === pid && !ids.has(it.id)) {
          ids.add(it.id);
          queue.push(it.id);
        }
      }
    }
    return ids;
  }, [items, editingItemId]);

  const selectableItems = useMemo(
    () => items.filter((it) => !excludedIds.has(it.id)),
    [items, excludedIds]
  );

  const currentParent = value ? items.find((it) => it.id === value) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm text-left dark:text-white hover:border-gray-300 dark:hover:border-gray-600 transition-colors flex items-center justify-between"
      >
        {currentParent ? (
          <span className="flex items-center gap-2 min-w-0">
            {currentParent.color && (
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: currentParent.color }}
              />
            )}
            <span className="truncate">{currentParent.name}</span>
          </span>
        ) : (
          <span className="text-gray-400">{placeholder}</span>
        )}
        <ChevronDown size={14} className="text-gray-400 shrink-0" />
      </button>
      <MultiSelectDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={title}
        items={selectableItems}
        selectedIds={value ? [value] : []}
        onChange={(ids) => onChange(ids[0] || null)}
        onConfirm={() => setIsOpen(false)}
        singleSelect
        allowSelectGroup
        searchPlaceholder={searchPlaceholder}
        emptyText={emptyText}
      />
    </>
  );
};
