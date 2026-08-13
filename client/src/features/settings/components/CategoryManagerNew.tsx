/**
 * CategoryManager - 基础分类管理（重构版）
 * 使用 BaseSettingManager 架构，代码量从 500+ 行减少到 100 行
 *
 * 职责：管理用户类型、供应商类型、任务状态等平级分类
 * 场景：SettingsPage 中三个分类标签页共用
 * 可替换性：可通过 renderExtraFields 和 renderNameColumn 扩展
 */

import React from 'react';
import api, { generateUUID } from '@/shared/api/client';
import { BasicCategory, CategoryDomain } from '@/shared/types';
import { useCategories } from '@/shared/context/CategoryContext';
import { BaseSettingManager } from './BaseSettingManager';
import type { BaseItem } from '../types';
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors';

// 扩展 BaseItem 定义分类特有的字段
interface Category extends BaseItem {
  domain: CategoryDomain;
  nameEn?: string;
  shortName?: string;
  code?: string;
}

interface CategoryManagerProps {
  domain: CategoryDomain;
  title: string;
  description: string;
}

export const CategoryManager: React.FC<CategoryManagerProps> = ({
  domain,
  title,
  description,
}) => {
  const { refreshCategories } = useCategories();

  // API 包装 - 适配 BaseSettingManager 需要的 SettingApi 接口
  const categoryApi = {
    getAll: () => api.categories.basic.getAll(domain),
    create: (data: Partial<Category>) =>
      api.categories.basic.create({
        ...data,
        id: generateUUID(),
        domain: domain,
      } as BasicCategory),
    update: (id: string, data: Partial<Category>) =>
      api.categories.basic.update(id, data),
    delete: api.categories.basic.delete,
  };

  return (
    <BaseSettingManager<Category>
      title={title}
      description={description}
      addButtonText="添加分类"
      api={categoryApi}
      enableTree={false}
      onRefresh={refreshCategories}
      // 分类特有的额外字段
      renderExtraFields={({ formData, onChange, items, editingItem }) => (
        <>
          {/* 英文名称和简称 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                英文名称
              </label>
              <input
                type="text"
                value={(formData as Category).nameEn || ''}
                onChange={(e) =>
                  onChange({ nameEn: e.target.value } as Partial<Category>)
                }
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
                placeholder="Full-time Employee"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                简称
              </label>
              <input
                type="text"
                value={(formData as Category).shortName || ''}
                onChange={(e) =>
                  onChange({ shortName: e.target.value } as Partial<Category>)
                }
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
                placeholder="FTE"
              />
            </div>
          </div>

          {/* 编码 */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              编码 (Code)
            </label>
            <input
              type="text"
              value={(formData as Category).code || ''}
              onChange={(e) =>
                onChange({
                  code: e.target.value.toUpperCase(),
                } as Partial<Category>)
              }
              disabled={!!editingItem}
              className={`w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 font-mono dark:text-white ${
                editingItem ? 'opacity-50 cursor-not-allowed' : ''
              }`}
              placeholder="FULL_TIME"
            />
          </div>

          {/* 排序 */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              排序 (Sort)
            </label>
            <input
              type="number"
              value={(formData as Category).sort || 0}
              onChange={(e) =>
                onChange({
                  sort: parseInt(e.target.value) || 0,
                } as Partial<Category>)
              }
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
              placeholder="0"
            />
            <p className="mt-1 text-xs text-gray-400">数字越小越靠前</p>
          </div>
        </>
      )}
      // 自定义名称列显示编码
      renderNameColumn={(item: Category) => (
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
};
