/**
 * DepartmentManager - 部门管理（重构版）
 * 使用 BaseSettingManager 架构，代码量从 500+ 行减少到 100 行
 */

import React from 'react';
import api, { generateUUID } from '@/shared/api/client';
import { useCategories } from '@/shared/context/CategoryContext';
import type { DepartmentCategory } from '@/shared/types';
import { BaseSettingManager } from './BaseSettingManager';
import type { TreeItem } from '../types';
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors';
import { TreeParentPicker } from '@/shared/components/TreeParentPicker';
import type { MultiSelectItem } from '@/shared/components/MultiSelectDialog';

// 扩展 TreeItem 定义部门特有的字段
interface Department extends TreeItem {
  nameEn: string;
  code: string;
}

interface DepartmentManagerProps {
  title: string;
  description: string;
}

export const DepartmentManager: React.FC<DepartmentManagerProps> = ({
  title,
  description,
}) => {
  const { refreshCategories } = useCategories();

  // 边界适配: BaseSettingManager 泛型按 name 渲染, 后端部门用 nameCn, 此处双向映射
  const toDepartment = (d: DepartmentCategory): Department => ({
    id: d.id,
    name: d.nameCn,
    nameEn: d.nameEn,
    code: d.code,
    parentId: d.parentId,
    sort: d.sort,
    isActive: d.isActive,
    color: d.color,
  });

  const fromDepartment = (data: Partial<Department>): Partial<DepartmentCategory> => {
    const out: Partial<DepartmentCategory> = {
      nameEn: data.nameEn,
      code: data.code,
      parentId: data.parentId,
      sort: data.sort,
      isActive: data.isActive,
      color: data.color,
    };
    if (data.name !== undefined) out.nameCn = data.name;
    return out;
  };

  // API 包装
  const departmentApi = {
    getAll: async () => (await api.categories.departments.getAll()).map(toDepartment),
    create: async (data: Partial<Department>) =>
      toDepartment(
        await api.categories.departments.create({
          ...fromDepartment(data),
          id: generateUUID(),
          isGroup: false,
        } as DepartmentCategory),
      ),
    update: async (id: string, data: Partial<Department>) =>
      toDepartment(await api.categories.departments.update(id, fromDepartment(data))),
    delete: api.categories.departments.delete,
  };

  return (
    <BaseSettingManager<Department>
      title={title}
      description={description}
      addButtonText="添加部门"
      api={departmentApi}
      enableTree={true}
      onRefresh={refreshCategories}
      // 部门特有的额外字段
      renderExtraFields={({ formData, onChange, items, editingItem }) => (
        <>
          {/* 上级部门 → 复用通用 TreeParentPicker */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              上级部门
            </label>
            <TreeParentPicker
              items={items as unknown as MultiSelectItem[]}
              editingItemId={editingItem?.id}
              value={(formData as Department).parentId ?? null}
              onChange={(parentId) =>
                onChange({ parentId } as Partial<Department>)
              }
              title="选择上级部门"
              placeholder="（无 - 顶级部门）"
              searchPlaceholder="搜索部门名称或编码..."
              emptyText="暂无可选部门"
            />
          </div>

          {/* 英文名称和编码 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                英文名称
              </label>
              <input
                type="text"
                value={(formData as Department).nameEn || ''}
                onChange={(e) =>
                  onChange({ nameEn: e.target.value } as Partial<Department>)
                }
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
                placeholder="Production"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                编码
              </label>
              <input
                type="text"
                value={(formData as Department).code || ''}
                onChange={(e) =>
                  onChange({
                    code: e.target.value.toUpperCase(),
                  } as Partial<Department>)
                }
                disabled={!!editingItem}
                className={`w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 font-mono dark:text-white ${
                  editingItem ? 'opacity-50 cursor-not-allowed' : ''
                }`}
                placeholder="PROD"
              />
            </div>
          </div>

          {/* 排序 */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              排序 (Sort)
            </label>
            <input
              type="number"
              value={(formData as Department).sort || 0}
              onChange={(e) =>
                onChange({
                  sort: parseInt(e.target.value) || 0,
                } as Partial<Department>)
              }
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
              placeholder="0"
            />
            <p className="mt-1 text-xs text-gray-400">数字越小越靠前</p>
          </div>
        </>
      )}
      // 自定义名称列显示编码
      renderNameColumn={(item: Department) => (
        <div className="flex items-center gap-3">
          <div
            className="w-2 h-2 rounded-full shrink-0 shadow-sm"
            style={{ backgroundColor: item.color || DEFAULT_COLORS.itemColor }}
          />
          <div className="flex-1 min-w-0">
            <div className="font-medium text-gray-900 dark:text-white text-sm">
              {item.name}
            </div>
            {item.code && (
              <div className="text-xs text-gray-400 font-mono mt-0.5">
                {item.code}
              </div>
            )}
          </div>
        </div>
      )}
    />
  );
}
