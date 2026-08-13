import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Zap, X, Check, ChevronDown } from 'lucide-react';
import type { PipelineStep } from '@/shared/types';

/**
 * 环节快速筛选组件
 *
 * 职责：在任务列表搜索栏旁提供一键按环节筛选的下拉面板
 * 场景：Production tab 下快速定位特定环节的任务
 * 可替换性：纯 UI 组件，通过 props 驱动，可替换为任意筛选 UI
 */

interface QuickStepFilterProps {
  /** 所有环节数据 */
  pipelineSteps: PipelineStep[];
  /** 当前选中的环节 ID 集合 */
  selectedStepIds: Set<string>;
  /** 选中状态变更回调 */
  onSelectionChange: (ids: Set<string>) => void;
}

/** 子环节行渲染（复用） */
function StepItem({
  step,
  isSelected,
  onToggle,
}: {
  step: PipelineStep;
  isSelected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`
        w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all
        ${
          isSelected
            ? 'bg-primary/10 text-primary font-medium'
            : 'text-text-base dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
        }
      `}
    >
      {/* 颜色指示器 */}
      <div
        className="w-2.5 h-2.5 rounded-full shrink-0"
        style={{ backgroundColor: step.color || '#94a3b8' }}
      />
      {/* 勾选 */}
      <div
        className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition-all
          ${
            isSelected
              ? 'bg-primary border-primary text-white'
              : 'border-gray-300 dark:border-gray-600'
          }
        `}
      >
        {isSelected && <Check size={10} />}
      </div>
      <span className="truncate">{step.name}</span>
      {step.shorten && (
        <span className="text-text-muted ml-auto shrink-0">
          {step.shorten}
        </span>
      )}
    </button>
  );
}

export function QuickStepFilter({
  pipelineSteps,
  selectedStepIds,
  onSelectionChange,
}: QuickStepFilterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // 点击外部关闭
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: MouseEvent) => {
      if (
        panelRef.current?.contains(e.target as Node) ||
        buttonRef.current?.contains(e.target as Node)
      )
        return;
      setIsOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [isOpen]);

  // 纯 parentId 驱动的树形结构
  const { roots, childrenByParent, selectableSteps } = useMemo(() => {
    const active = pipelineSteps.filter((s) => s.isActive);

    // parentId == null → 顶级节点
    const rootNodes = active
      .filter((s) => !s.parentId)
      .sort((a, b) => a.sort - b.sort);

    // 按 parentId 归组
    const cMap = new Map<string, PipelineStep[]>();
    for (const s of active) {
      if (s.parentId) {
        const list = cMap.get(s.parentId) ?? [];
        list.push(s);
        cMap.set(s.parentId, list);
      }
    }
    for (const list of cMap.values()) list.sort((a, b) => a.sort - b.sort);

    // 可选环节 = 没有子节点的叶子节点（有子节点的视为分组）
    const parentIds = new Set(cMap.keys());
    const selectable = active.filter((s) => !parentIds.has(s.id));

    return { roots: rootNodes, childrenByParent: cMap, selectableSteps: selectable };
  }, [pipelineSteps]);

  const isActive = selectedStepIds.size > 0;

  const toggleStep = (id: string) => {
    const next = new Set(selectedStepIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    onSelectionChange(next);
  };

  // 获取某节点下所有可选叶子（递归）
  const getSelectableDescendants = (nodeId: string): string[] => {
    const children = childrenByParent.get(nodeId) ?? [];
    if (children.length === 0) return [nodeId]; // 自身就是叶子
    return children.flatMap((c) => getSelectableDescendants(c.id));
  };

  // 一键选择/取消某组的全部叶子环节
  const toggleGroup = (groupId: string) => {
    const leafIds = getSelectableDescendants(groupId);
    const allSelected = leafIds.every((id) => selectedStepIds.has(id));

    const next = new Set(selectedStepIds);
    if (allSelected) {
      leafIds.forEach((id) => next.delete(id));
    } else {
      leafIds.forEach((id) => next.add(id));
    }
    onSelectionChange(next);
  };

  const clearAll = () => onSelectionChange(new Set());

  // 选中环节的名称摘要
  const selectedLabel = useMemo(() => {
    if (selectedStepIds.size === 0) return '';
    const names = selectableSteps
      .filter((s) => selectedStepIds.has(s.id))
      .map((s) => s.shorten || s.name);
    if (names.length <= 2) return names.join(' / ');
    return `${names.slice(0, 2).join(' / ')} +${names.length - 2}`;
  }, [selectedStepIds, selectableSteps]);

  /** 递归渲染节点 */
  const renderNode = (node: PipelineStep, depth: number) => {
    const children = childrenByParent.get(node.id);
    const hasChildren = children && children.length > 0;

    // 有子节点 → 渲染为分组
    if (hasChildren) {
      const leafIds = getSelectableDescendants(node.id);
      const allSelected = leafIds.length > 0 && leafIds.every((id) => selectedStepIds.has(id));
      const someSelected = !allSelected && leafIds.some((id) => selectedStepIds.has(id));

      return (
        <div key={node.id} className="space-y-0.5">
          <button
            type="button"
            onClick={() => toggleGroup(node.id)}
            className={`
              w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all
              ${
                allSelected
                  ? 'bg-primary/10 text-primary'
                  : someSelected
                    ? 'bg-primary/5 text-text-base dark:text-white'
                    : 'text-text-muted hover:bg-gray-50 dark:hover:bg-gray-800'
              }
            `}
            style={{ paddingLeft: `${depth * 12 + 10}px` }}
          >
            {/* 勾选指示器 */}
            <div
              className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition-all
                ${
                  allSelected
                    ? 'bg-primary border-primary text-white'
                    : someSelected
                      ? 'border-primary bg-primary/20'
                      : 'border-gray-300 dark:border-gray-600'
                }
              `}
            >
              {allSelected && <Check size={10} />}
              {someSelected && (
                <div className="w-1.5 h-1.5 rounded-sm bg-primary" />
              )}
            </div>
            {node.color && (
              <div
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: node.color }}
              />
            )}
            <span>{node.name}</span>
            <span className="text-text-muted font-normal ml-auto">
              {leafIds.length}
            </span>
          </button>
          <div className="space-y-0.5">
            {children.map((child) => renderNode(child, depth + 1))}
          </div>
        </div>
      );
    }

    // 叶子节点 → 可选
    return (
      <div key={node.id} style={{ paddingLeft: `${depth * 12}px` }}>
        <StepItem
          step={node}
          isSelected={selectedStepIds.has(node.id)}
          onToggle={() => toggleStep(node.id)}
        />
      </div>
    );
  };

  return (
    <div className="relative">
      {/* 触发按钮 */}
      <button
        type="button"
        ref={buttonRef}
        onClick={() => setIsOpen(!isOpen)}
        className={`
          flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all border-none outline-none
          focus:ring-2 focus:ring-black/5 dark:focus:ring-white/5 active:scale-95
          ${
            isActive
              ? 'bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary'
              : 'bg-gray-50 dark:bg-gray-800 text-gray-400 hover:text-black dark:hover:text-white'
          }
        `}
        title="快速环节筛选"
      >
        <Zap size={16} />
        {isActive && (
          <>
            <span className="max-w-30 truncate text-xs">
              {selectedLabel}
            </span>
            <ChevronDown
              size={14}
              className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
            />
          </>
        )}
      </button>

      {/* 清除角标 */}
      {isActive && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            clearAll();
          }}
          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-primary text-white flex items-center justify-center hover:bg-red-500 transition-colors z-10"
          title="清除筛选"
        >
          <X size={10} />
        </button>
      )}

      {/* 下拉面板 */}
      {isOpen && (
        <div
          ref={panelRef}
          className="absolute top-full left-0 mt-2 w-72 max-h-100 overflow-y-auto
            bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-800
            z-50 p-3 space-y-1 custom-scrollbar"
        >
          {/* 头部 */}
          <div className="flex items-center justify-between pb-2 mb-1 border-b border-gray-100 dark:border-gray-800">
            <span className="text-xs font-bold text-text-muted">
              按环节筛选
            </span>
            {isActive && (
              <button
                type="button"
                onClick={clearAll}
                className="text-xs text-primary hover:text-red-500 transition-colors"
              >
                清除全部
              </button>
            )}
          </div>

          {/* 递归渲染树 */}
          {roots.map((node) => renderNode(node, 0))}
        </div>
      )}
    </div>
  );
}
