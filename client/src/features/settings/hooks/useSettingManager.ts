/**
 * 通用设置管理器 Hook
 * 封装设置管理的通用逻辑：CRUD、表单状态、加载状态、错误处理
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { BaseItem, TreeItem } from '../types';

interface UseSettingManagerOptions<T extends BaseItem> {
  api: {
    getAll: () => Promise<T[]>;
    create: (data: Partial<T>) => Promise<T>;
    update: (id: string, data: Partial<T>) => Promise<T>;
    delete: (id: string) => Promise<void>;
  };
  enableTree?: boolean;
  onRefresh?: () => Promise<void>;
}

export function useSettingManager<T extends BaseItem>(options: UseSettingManagerOptions<T>) {
  const { api, enableTree = false, onRefresh } = options;

  // 数据状态
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // 表单状态：formData 已下沉到 SettingFormModal 内部，hook 仅维持"打开/编辑哪条"
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<T | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // 获取数据
  const fetchItems = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.getAll();
      const sorted = data.sort((a, b) => a.sort - b.sort);
      setItems(sorted);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('获取数据失败'));
      console.error('Failed to fetch items:', err);
    } finally {
      setLoading(false);
    }
  }, [api]);

  // 初始化加载
  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  // 构建树形数据
  const treeData = useMemo(() => {
    if (!enableTree) return items;

    const buildTree = (parentId: string | null = null, level = 0): T[] => {
      const children = items
        .filter((item) => (item as unknown as TreeItem).parentId === parentId)
        .sort((a, b) => a.sort - b.sort);

      return children.reduce((acc, child) => {
        const childWithLevel = { ...child, level } as T;
        return [...acc, childWithLevel, ...buildTree(child.id, level + 1)];
      }, [] as T[]);
    };

    const normalTree = buildTree();
    
    // 处理孤儿节点：parentId 不为 null 但父节点不存在的部门
    const allIds = new Set(items.map((i) => i.id));
    const orphanNodes = items.filter((item) => {
      const treeItem = item as unknown as TreeItem;
      return treeItem.parentId !== null && !allIds.has(treeItem.parentId);
    });
    
    // 将孤儿节点作为顶级部门附加在最后
    const orphanNodesWithLevel = orphanNodes.map((node) => ({ ...node, level: 0 } as T));
    
    return [...normalTree, ...orphanNodesWithLevel];
  }, [items, enableTree]);

  // 新建态默认值工厂：每次 SettingFormModal 挂载时调用一次，
  // 保证拿到调用瞬间最新的 items 来算 sort
  const buildInitialFormData = useCallback(
    (): Partial<T> => ({
      name: '',
      color: 'var(--color-neutral-fallback)',
      sort:
        items.length > 0 ? Math.max(...items.map((i) => i.sort)) + 10 : 10,
      isActive: true,
    } as Partial<T>),
    [items]
  );

  // 打开创建弹窗
  const openCreateModal = useCallback(() => {
    setEditingItem(null);
    setIsModalOpen(true);
  }, []);

  // 打开编辑弹窗
  const openEditModal = useCallback((item: T) => {
    setEditingItem(item);
    setIsModalOpen(true);
  }, []);

  // 关闭弹窗
  const closeModal = useCallback(() => {
    setIsModalOpen(false);
    setEditingItem(null);
  }, []);

  // 提交表单：formData 从 SettingFormModal 上抛
  const handleSubmit = useCallback(
    async (formData: Partial<T>) => {
      try {
        if (editingItem) {
          await api.update(editingItem.id, formData);
        } else {
          await api.create(formData);
        }
        await fetchItems();
        if (onRefresh) await onRefresh();
        closeModal();
      } catch (error) {
        console.error('Failed to save:', error);
        alert('保存失败，请重试');
      }
    },
    [api, editingItem, fetchItems, onRefresh, closeModal]
  );

  // 确认删除
  const confirmDelete = useCallback((id: string) => {
    setDeleteConfirmId(id);
  }, []);

  // 取消删除
  const cancelDelete = useCallback(() => {
    setDeleteConfirmId(null);
  }, []);

  // 执行删除
  const handleDelete = useCallback(
    async (id: string) => {
      try {
        // 检查是否有子项（树形结构）
        if (enableTree) {
          const hasChildren = items.some((item) => (item as unknown as TreeItem).parentId === id);
          if (hasChildren) {
            alert('无法删除：该项下还有子项');
            return;
          }
        }

        await api.delete(id);
        setDeleteConfirmId(null);
        await fetchItems();
        if (onRefresh) await onRefresh();
      } catch (error) {
        console.error('Failed to delete:', error);
        alert('删除失败，可能该项正在被使用');
      }
    },
    [api, items, enableTree, fetchItems, onRefresh]
  );

  // 内联更新
  const handleInlineUpdate = useCallback(
    async (id: string, field: keyof T, value: any) => {
      try {
        await api.update(id, { [field]: value } as Partial<T>);
        setItems((prev) =>
          prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
        );
        if (onRefresh) await onRefresh();
      } catch (error) {
        console.error('Failed to update field:', error);
        fetchItems(); // 恢复数据
      }
    },
    [api, fetchItems, onRefresh]
  );

  // 切换启用/停用状态
  const toggleItemActive = useCallback(
    async (item: T) => {
      await handleInlineUpdate(item.id, 'isActive' as keyof T, !item.isActive);
    },
    [handleInlineUpdate]
  );

  return {
    items,
    loading,
    error,
    isModalOpen,
    editingItem,
    deleteConfirmId,
    treeData,
    fetchItems,
    openCreateModal,
    openEditModal,
    closeModal,
    buildInitialFormData,
    handleSubmit,
    handleDelete,
    confirmDelete,
    cancelDelete,
    handleInlineUpdate,
    toggleItemActive,
  };
}
