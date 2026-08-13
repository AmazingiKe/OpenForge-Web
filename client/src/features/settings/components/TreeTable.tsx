/**
 * 层级树形表格组件
 * 清晰的视觉层级引导线 + 贝塞尔曲线连接
 */

import React, { useState, useMemo } from 'react';
import { ChevronRight, ChevronDown } from 'lucide-react';
import { BaseItem, TreeItem, DESIGN_TOKENS } from '../types';

interface TreeTableProps<T extends BaseItem & TreeItem> {
  items: T[];
  loading?: boolean;
  expandedIds?: Set<string>;
  onToggleExpand?: (id: string) => void;
  renderNode: (item: T, context: {
    level: number;
    isExpanded: boolean;
    hasChildren: boolean;
    toggleExpand: () => void;
  }) => React.ReactNode;
  emptyState?: React.ReactNode;
}

// 计算节点的层级路径
function getNodePath<T extends BaseItem & TreeItem>(
  items: T[],
  nodeId: string,
  path: string[] = []
): string[] {
  const node = items.find((i) => i.id === nodeId);
  if (!node || !node.parentId) return path;
  return getNodePath(items, node.parentId, [node.parentId, ...path]);
}

// 检查节点是否展开
function isNodeExpanded(
  nodeId: string,
  expandedIds: Set<string>,
  defaultExpanded = true
): boolean {
  if (expandedIds.has(nodeId)) return true;
  if (expandedIds.has(`-${nodeId}`)) return false;
  return defaultExpanded;
}

export function TreeTable<T extends BaseItem & TreeItem>({
  items,
  loading,
  expandedIds: controlledExpandedIds,
  onToggleExpand,
  renderNode,
  emptyState,
}: TreeTableProps<T>) {
  const [internalExpandedIds, setInternalExpandedIds] = useState<Set<string>>(
    () => new Set(items.map((i) => i.id))
  );

  const expandedIds = controlledExpandedIds ?? internalExpandedIds;

  const handleToggleExpand = (id: string) => {
    if (onToggleExpand) {
      onToggleExpand(id);
    } else {
      setInternalExpandedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
          next.add(`-${id}`); // 标记为折叠
        } else {
          next.add(id);
          next.delete(`-${id}`);
        }
        return next;
      });
    }
  };

  // 构建可见的树形数据
  const visibleItems = useMemo(() => {
    const result: Array<{
      item: T;
      level: number;
      path: string[];
      hasChildren: boolean;
      isExpanded: boolean;
    }> = [];

    const traverse = (parentId: string | null = null, level = 0, path: string[] = []) => {
      const children = items
        .filter((item) => item.parentId === parentId)
        .sort((a, b) => a.sort - b.sort);

      children.forEach((child) => {
        const childPath = [...path, child.id];
        const hasChildren = items.some((i) => i.parentId === child.id);
        const isExpanded = isNodeExpanded(child.id, expandedIds);

        result.push({
          item: child,
          level,
          path: childPath,
          hasChildren,
          isExpanded,
        });

        // 递归显示子节点（如果展开）
        if (isExpanded) {
          traverse(child.id, level + 1, childPath);
        }
      });
    };

    traverse();
    return result;
  }, [items, expandedIds]);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-12">
        <div className="w-8 h-8 border-2 border-gray-300 border-t-black rounded-full animate-spin" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      emptyState || (
        <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-8">
          <div className="w-16 h-16 bg-gray-50 dark:bg-gray-900 rounded-full flex items-center justify-center mb-4">
            <svg className="w-8 h-8 opacity-20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
            </svg>
          </div>
          <p>暂无数据</p>
        </div>
      )
    );
  }

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[600px] py-4">
        {visibleItems.map(({ item, level, path, hasChildren, isExpanded }) => (
          <div
            key={item.id}
            className="relative"
            style={{
              marginLeft: level > 0 ? `${level * 32 + 8}px` : '0',
            }}
          >
            {/* 层级连接线 */}
            {level > 0 && (
              <div
                className="absolute -left-[24px] top-0 bottom-0 flex items-start pt-6"
              >
                {/* 竖线 */}
                <div
                  className="w-px h-full bg-gradient-to-b from-gray-300 to-transparent dark:from-gray-600"
                  style={{
                    position: 'absolute',
                    left: '0',
                    top: '0',
                    height: '50%',
                  }}
                />
                {/* 横线 - 贝塞尔曲线效果 */}
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  className="absolute -left-[1px] top-[12px]"
                >
                  <path
                    d="M 0 0 C 12 0, 12 12, 24 12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                    className="text-gray-300 dark:text-gray-600"
                  />
                </svg>
              </div>
            )}

            {/* 节点内容 */}
            <div className="relative">
              {renderNode(item, {
                level,
                isExpanded,
                hasChildren,
                toggleExpand: () => handleToggleExpand(item.id),
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
