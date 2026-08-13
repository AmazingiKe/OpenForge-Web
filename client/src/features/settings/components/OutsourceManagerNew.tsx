/**
 * OutsourceManager - 外包分类管理（重构版）
 * 使用 BaseSettingManager 架构，代码量从 450+ 行减少到 100 行
 *
 * 职责：管理外包任务类型的树形分类
 * 场景：SettingsPage 中外包分类标签页
 * 可替换性：可通过 renderExtraFields 和 renderNameColumn 扩展
 */

import React from 'react';
import api, { generateUUID } from '@/shared/api/client';
import { OutsourceCategory } from '@/shared/types';
import { useCategories } from '@/shared/context/CategoryContext';
import { BaseSettingManager } from './BaseSettingManager';
import type { TreeItem } from '../types';
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors';
import { TreeParentPicker } from '@/shared/components/TreeParentPicker';
import type { MultiSelectItem } from '@/shared/components/MultiSelectDialog';

// 扩展 TreeItem 定义外包分类特有的字段
interface Outsource extends TreeItem {
  code?: string;
  nameEn?: string;
  shortName?: string;
  isGroup: boolean;
  materializedPath: string;
  depth: number;
  isSystem: boolean;
}

interface OutsourceManagerProps {
  title: string;
  description: string;
}

export const OutsourceManager: React.FC<OutsourceManagerProps> = ({
  title,
  description,
}) => {
  const { refreshCategories } = useCategories();

  // API 包装 - 适配 BaseSettingManager 需要的 SettingApi 接口
  // 增删改全部走 outsource 资源端点（/organization/outsource-categories），
  // 不可再误接 basic（/system/categories）——那是另一张通用分类表
  const outsourceApi = {
    getAll: api.categories.outsource.getAll,
    create: (data: Partial<Outsource>) =>
      api.categories.outsource.create({
        ...data,
        id: generateUUID(),
      } as any),
    update: (id: string, data: Partial<Outsource>) =>
      api.categories.outsource.update(id, data as any),
    delete: api.categories.outsource.delete,
  };

  return (
    <BaseSettingManager<Outsource>
      title={title}
      description={description}
      addButtonText="添加分类"
      api={outsourceApi}
      enableTree={true}
      onRefresh={refreshCategories}
      // 外包分类特有的额外字段
      renderExtraFields={({ formData, onChange, items, editingItem }) => (
        <>
          {/* 业务编码（唯一标识，创建后不可改）*/}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              编码 (Code)
            </label>
            <input
              type="text"
              required
              value={(formData as Outsource).code || ''}
              onChange={(e) =>
                onChange({ code: e.target.value } as Partial<Outsource>)
              }
              disabled={!!editingItem}
              className={`w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 font-mono dark:text-white ${
                editingItem ? 'opacity-50 cursor-not-allowed' : ''
              }`}
              placeholder="MODELING"
            />
            {editingItem && (
              <p className="mt-1 text-xs text-gray-400">编码创建后不可修改</p>
            )}
          </div>

          {/* 上级分类 → 复用通用 TreeParentPicker */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              上级分类
            </label>
            <TreeParentPicker
              items={items as unknown as MultiSelectItem[]}
              editingItemId={editingItem?.id}
              value={(formData as Outsource).parentId ?? null}
              onChange={(parentId) =>
                onChange({ parentId } as Partial<Outsource>)
              }
              title="选择上级分类"
              placeholder="（无 - 顶级分类）"
              searchPlaceholder="搜索分类名称..."
              emptyText="暂无可选分类"
            />
          </div>

          {/* 排序 */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              排序 (Sort)
            </label>
            <input
              type="number"
              value={(formData as Outsource).sort || 0}
              onChange={(e) =>
                onChange({
                  sort: parseInt(e.target.value) || 0,
                } as Partial<Outsource>)
              }
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
              placeholder="0"
            />
            <p className="mt-1 text-xs text-gray-400">数字越小越靠前</p>
          </div>
        </>
      )}
      // 自定义名称列显示备注
      renderNameColumn={(item: Outsource) => {
        const level = item.level || 0;
        return (
          <div
            className="flex items-center gap-3"
            style={{ paddingLeft: level > 0 ? `${level * 24}px` : undefined }}
          >
            {level > 0 && (
              <div className="w-4 h-px bg-gray-300 dark:bg-gray-600 shrink-0" />
            )}
            <div
              className="w-2 h-2 rounded-full shrink-0 shadow-sm"
              style={{ backgroundColor: item.color || DEFAULT_COLORS.itemColor }}
            />
            <div className="flex-1 min-w-0">
              <div className="font-medium text-gray-900 dark:text-white text-sm">
                {item.name}
              </div>
              {item.note && (
                <div className="text-xs text-gray-500 mt-1">{item.note}</div>
              )}
            </div>
          </div>
        );
      }}
    />
  );
};
