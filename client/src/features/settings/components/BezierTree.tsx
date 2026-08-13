/**
 * 贝塞尔曲线树形组件
 * 使用 SVG 绘制流畅的曲线连接父子节点
 */

import React, { useRef, useEffect, useState } from 'react';
import { ChevronRight, ChevronDown } from 'lucide-react';
import { BaseItem, TreeItem } from '../types';

interface TreeNodeData extends BaseItem, TreeItem {
  children?: TreeNodeData[];
  expanded?: boolean;
}

interface BezierTreeProps<T extends BaseItem & TreeItem> {
  items: T[];
  loading?: boolean;
  renderNode: (item: T, actions: NodeActions) => React.ReactNode;
  onToggleExpand?: (item: T) => void;
  emptyState?: React.ReactNode;
}

interface NodeActions {
  toggleExpand: () => void;
  isExpanded: boolean;
  hasChildren: boolean;
}

// 构建树形结构
function buildTree<T extends BaseItem & TreeItem>(
  items: T[],
  parentId: string | null = null
): TreeNodeData[] {
  const children = items
    .filter((item) => item.parentId === parentId)
    .sort((a, b) => a.sort - b.sort);

  return children.map((child) => ({
    ...child,
    children: buildTree(items, child.id),
    expanded: true, // 默认展开
  }));
}

// 贝塞尔曲线路径计算
function generatePath(
  startX: number,
  startY: number,
  endX: number,
  endY: number
): string {
  // 控制点，使曲线更自然
  const controlPoint1X = startX + (endX - startX) * 0.5;
  const controlPoint1Y = startY;
  const controlPoint2X = startX + (endX - startX) * 0.5;
  const controlPoint2Y = endY;

  // 使用三次贝塞尔曲线
  return `M ${startX} ${startY} C ${controlPoint1X} ${controlPoint1Y}, ${controlPoint2X} ${controlPoint2Y}, ${endX} ${endY}`;
}

// 树节点组件
interface TreeNodeProps<T extends BaseItem & TreeItem> {
  node: TreeNodeData;
  level: number;
  parentX: number;
  onToggle: (id: string) => void;
  renderNode: (item: T, actions: NodeActions) => React.ReactNode;
  nodePositions: Map<string, { x: number; y: number }>;
  onPositionUpdate: (id: string, x: number, y: number) => void;
}

function TreeNode<T extends BaseItem & TreeItem>({
  node,
  level,
  parentX,
  onToggle,
  renderNode,
  nodePositions,
  onPositionUpdate,
}: TreeNodeProps<T>) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const hasChildren = node.children && node.children.length > 0;
  const currentX = level * 280; // 每层缩进 280px
  const currentY = 0; // 由 flex 布局控制

  useEffect(() => {
    if (nodeRef.current) {
      const rect = nodeRef.current.getBoundingClientRect();
      const parent = nodeRef.current.parentElement?.parentElement;
      if (parent) {
        const parentRect = parent.getBoundingClientRect();
        onPositionUpdate(
          node.id,
          rect.left - parentRect.left + rect.width / 2,
          rect.top - parentRect.top + rect.height / 2
        );
      }
    }
  }, [node.id, onPositionUpdate, node.expanded]);

  const actions: NodeActions = {
    toggleExpand: () => onToggle(node.id),
    isExpanded: !!node.expanded,
    hasChildren,
  };

  return (
    <div className="relative">
      {/* 节点内容 */}
      <div
        ref={nodeRef}
        className="relative z-10"
        style={{ marginLeft: currentX }}
      >
        {renderNode(node as T, actions)}
      </div>

      {/* 子节点 */}
      {hasChildren && node.expanded && (
        <div className="mt-2 space-y-2">
          {node.children!.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              level={level + 1}
              parentX={currentX}
              onToggle={onToggle}
              renderNode={renderNode}
              nodePositions={nodePositions}
              onPositionUpdate={onPositionUpdate}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// 主组件
export function BezierTree<T extends BaseItem & TreeItem>({
  items,
  loading,
  renderNode,
  onToggleExpand,
  emptyState,
}: BezierTreeProps<T>) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    // 默认全部展开
    const ids = new Set<string>();
    items.forEach((item) => ids.add(item.id));
    return ids;
  });

  const [nodePositions, setNodePositions] = useState<
    Map<string, { x: number; y: number }>
  >(new Map());

  const handleToggle = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    onToggleExpand?.(items.find((i) => i.id === id)!);
  };

  const handlePositionUpdate = (id: string, x: number, y: number) => {
    setNodePositions((prev) => {
      const next = new Map(prev);
      next.set(id, { x, y });
      return next;
    });
  };

  // 构建带展开状态的树
  const buildExpandedTree = (
    items: T[],
    parentId: string | null = null
  ): TreeNodeData[] => {
    const children = items
      .filter((item) => item.parentId === parentId)
      .sort((a, b) => a.sort - b.sort);

    return children.map((child) => ({
      ...child,
      children: buildExpandedTree(items, child.id),
      expanded: expandedIds.has(child.id),
    }));
  };

  const treeData = buildExpandedTree(items);

  // 生成连接线
  const generateConnections = () => {
    const connections: Array<{
      id: string;
      path: string;
    }> = [];

    const traverse = (node: TreeNodeData, parentId?: string) => {
      if (parentId && node.expanded) {
        const parentPos = nodePositions.get(parentId);
        const currentPos = nodePositions.get(node.id);

        if (parentPos && currentPos) {
          connections.push({
            id: `${parentId}-${node.id}`,
            path: generatePath(
              parentPos.x,
              parentPos.y,
              currentPos.x,
              currentPos.y
            ),
          });
        }
      }

      if (node.children && node.expanded) {
        node.children.forEach((child) => traverse(child, node.id));
      }
    };

    treeData.forEach((root) => traverse(root));
    return connections;
  };

  const connections = generateConnections();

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
            <svg
              className="w-8 h-8 opacity-20"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 6h16M4 10h16M4 14h16M4 18h16"
              />
            </svg>
          </div>
          <p>暂无数据</p>
        </div>
      )
    );
  }

  return (
    <div className="relative min-h-[400px] overflow-auto">
      {/* SVG 连接线层 */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{ zIndex: 1 }}
      >
        {connections.map((conn) => (
          <path
            key={conn.id}
            d={conn.path}
            fill="none"
            stroke="#e5e7eb"
            strokeWidth={2}
            className="dark:stroke-gray-700"
          />
        ))}
      </svg>

      {/* 节点层 */}
      <div className="relative z-10 p-4 space-y-4">
        {treeData.map((root) => (
          <TreeNode
            key={root.id}
            node={root}
            level={0}
            parentX={0}
            onToggle={handleToggle}
            renderNode={renderNode}
            nodePositions={nodePositions}
            onPositionUpdate={handlePositionUpdate}
          />
        ))}
      </div>
    </div>
  );
}
