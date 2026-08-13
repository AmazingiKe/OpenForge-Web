import React from 'react';
import api, { generateUUID } from '@/shared/api/client';
import type { ProjectTypeCategory } from '@/shared/types/projectTypeCategories';
import { useCategories } from '@/shared/context/CategoryContext';
import { BaseSettingManager } from './BaseSettingManager';
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors';
import type { BaseItem } from '../types';

interface ProjectTypeItem extends BaseItem {
  code: string;
  nameEn?: string;
  shortName?: string;
  note?: string;
  isSystem: boolean;
}

interface Props {
  title: string;
  description: string;
}

export function ProjectTypeCategoryManager({ title, description }: Props) {
  const { refreshCategories } = useCategories();

  const categoryApi = {
    getAll: () => api.projectTypeCategories.getAll(),
    create: (data: Partial<ProjectTypeItem>) =>
      api.projectTypeCategories.create({
        id: generateUUID(),
        code: data.code || '',
        name: data.name || '',
        nameEn: data.nameEn,
        shortName: data.shortName,
        note: data.note,
        sort: data.sort || 0,
        isActive: data.isActive ?? true,
        isSystem: data.isSystem ?? false,
        color: data.color,
      } as ProjectTypeCategory),
    update: (id: string, data: Partial<ProjectTypeItem>) => api.projectTypeCategories.update(id, data),
    delete: api.projectTypeCategories.delete,
  };

  return (
    <BaseSettingManager<ProjectTypeItem>
      title={title}
      description={description}
      addButtonText="添加项目类型"
      api={categoryApi}
      onRefresh={refreshCategories}
      renderExtraFields={({ formData, onChange, editingItem }) => (
        <>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">英文名称</label>
              <input
                type="text"
                value={(formData as ProjectTypeItem).nameEn || ''}
                onChange={(e) => onChange({ nameEn: e.target.value } as Partial<ProjectTypeItem>)}
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
                placeholder="Pitch"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">简称</label>
              <input
                type="text"
                value={(formData as ProjectTypeItem).shortName || ''}
                onChange={(e) => onChange({ shortName: e.target.value } as Partial<ProjectTypeItem>)}
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
                placeholder="CG"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">编码 (Code)</label>
              <input
                type="text"
                value={(formData as ProjectTypeItem).code || ''}
                onChange={(e) => onChange({ code: e.target.value.toUpperCase() } as Partial<ProjectTypeItem>)}
                disabled={!!editingItem}
                className={`w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm font-mono outline-none focus:ring-2 focus:ring-black/5 dark:text-white ${
                  editingItem ? 'opacity-50 cursor-not-allowed' : ''
                }`}
                placeholder="PITCH"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">排序 (Sort)</label>
              <input
                type="number"
                value={(formData as ProjectTypeItem).sort || 0}
                onChange={(e) => onChange({ sort: parseInt(e.target.value) || 0 } as Partial<ProjectTypeItem>)}
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
              />
              <p className="mt-1 text-xs text-gray-400">数字越小越靠前</p>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">备注</label>
            <textarea
              value={(formData as ProjectTypeItem).note || ''}
              onChange={(e) => onChange({ note: e.target.value } as Partial<ProjectTypeItem>)}
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white min-h-[80px]"
              placeholder="请输入备注信息..."
            />
          </div>
        </>
      )}
      renderNameColumn={(item) => (
        <div className="flex items-center gap-3">
          <div
            className="w-2 h-2 rounded-full shrink-0 shadow-sm"
            style={{ backgroundColor: item.color || DEFAULT_COLORS.itemColor }}
          />
          <div className="flex-1 min-w-0">
            <div className="font-medium text-gray-900 dark:text-white text-sm">
              {item.name}
              {item.nameEn && <span className="text-xs text-gray-500 ml-2 font-normal">({item.nameEn})</span>}
            </div>
            <div className="text-xs text-gray-400 font-mono mt-0.5">{item.code}</div>
          </div>
        </div>
      )}
    />
  );
}
