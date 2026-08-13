import { useMemo } from 'react';
import { TreeCategory, TreeNodeWithLevel } from '@/shared/types';

interface UseTreeDataOptions {
  parentKey?: string;
  sortKey?: string;
}

/**
 * 通用树形数据处理 Hook
 * 将扁平的分类数据转换为带层级信息的树形结构
 *
 * @param items 分类数据数组
 * @param options 配置选项
 * @returns 带层级信息的树形数据
 */
export function useTreeData<T extends TreeCategory>(
  items: T[],
  options: UseTreeDataOptions = {}
) {
  const { parentKey = 'parentId', sortKey = 'sort' } = options;

  const treeData = useMemo(() => {
    const buildTree = (
      parentId: string | null = null,
      level = 0
    ): Array<T & TreeNodeWithLevel<T>> => {
      const children = items
        .filter(item => item[parentKey as keyof T] === parentId)
        .sort((a, b) => (a[sortKey as keyof T] as number) - (b[sortKey as keyof T] as number));

      return children.reduce((acc, child) => {
        return [
          ...acc,
          { ...child, level },
          ...buildTree(child.id, level + 1)
        ];
      }, [] as Array<T & TreeNodeWithLevel<T>>);
    };

    return buildTree();
  }, [items, parentKey, sortKey]);

  return treeData;
}
