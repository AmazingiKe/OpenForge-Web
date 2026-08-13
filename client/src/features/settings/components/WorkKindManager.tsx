/**
 * WorkKindManager - 业务分类管理
 * 使用 BaseSettingManager 架构，管理业务分类的完整字段
 *
 * 职责：管理业务分类（WorkKind）的 CRUD 操作
 * 场景：SettingsPage 中业务分类标签页
 * 可替换性：可通过 renderExtraFields 和 renderNameColumn 扩展
 */

import React from 'react';
import api, { generateUUID } from '@/shared/api/client';
import { WorkKindCategory, DetailTableCode, DETAIL_TABLE_MAP } from '@/shared/types';
import { useCategories } from '@/shared/context/CategoryContext';
import { BaseSettingManager } from './BaseSettingManager';
import type { TreeItem, SettingApi } from '../types';
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors';
import { TreeParentPicker } from '@/shared/components/TreeParentPicker';
import type { MultiSelectItem } from '@/shared/components/MultiSelectDialog';

interface WorkKind extends TreeItem {
  nameEn?: string;
  shortName?: string;
  code: string;
  parentId: string | null;
  isGroup: boolean;
  materializedPath: string;
  depth: number;
  requiresTimeSpan: boolean;
  allowsTimeSpan: boolean;
  requiresProject: boolean;
  requiresAssignee: boolean;
  isBillable: boolean;
  detailTableCode: DetailTableCode | null;
  note?: string;
  color?: string;
  defaultDurationDays?: number;
  isSystem: boolean;
  isActive: boolean;
  sort: number;
}

interface WorkKindManagerProps {
  title: string;
  description: string;
}

const DETAIL_TABLE_OPTIONS = [
  { value: '', label: '(无)' },
  { value: 'PRODUCTION', label: 'PRODUCTION - 内部制作类明细' },
  { value: 'OUTSOURCE', label: 'OUTSOURCE - 外部外包类明细' },
  { value: 'INTERNAL', label: 'INTERNAL - 行政/会议类明细' },
  { value: 'EXTRA', label: 'EXTRA - 额外支出类明细' },
];

export const WorkKindManager: React.FC<WorkKindManagerProps> = ({
  title,
  description,
}) => {
  const { refreshCategories } = useCategories();

  const workKindApi: SettingApi<WorkKind> = {
    getAll: async () => {
      const kinds = await api.workKinds.getAll();
      return kinds as unknown as WorkKind[];
    },
    create: async (data: Partial<WorkKind>) => {
      const newKind = {
        ...data,
        id: generateUUID(),
        materializedPath: data.parentId ? '' : '.',
        depth: data.parentId ? 1 : 0,
      } as WorkKindCategory;
      const result = await api.workKinds.create(newKind);
      return result as unknown as WorkKind;
    },
    update: async (id: string, data: Partial<WorkKind>) => {
      const result = await api.workKinds.update(id, data as Partial<WorkKindCategory>);
      return result as unknown as WorkKind;
    },
    delete: async (id: string) => {
      await api.workKinds.delete(id);
    },
  };

  return (
    <BaseSettingManager<WorkKind>
      title={title}
      description={description}
      addButtonText="添加分类"
      api={workKindApi}
      enableTree={true}
      onRefresh={refreshCategories}
      renderExtraFields={({ formData, onChange, items, editingItem }) => (
        <>
          {/* 上级分类 → 复用通用 TreeParentPicker（缩进/分组识别由弹窗内置） */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              上级分类
            </label>
            <TreeParentPicker
              items={items as unknown as MultiSelectItem[]}
              editingItemId={editingItem?.id}
              value={(formData as WorkKind).parentId ?? null}
              onChange={(parentId) =>
                onChange({ parentId } as Partial<WorkKind>)
              }
              title="选择上级分类"
              placeholder="（无 - 顶级分类）"
              searchPlaceholder="搜索分类名称或编码..."
              emptyText="暂无可选分类"
            />
          </div>

          {/* 英文名称和简称 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                英文名称
              </label>
              <input
                type="text"
                value={(formData as WorkKind).nameEn || ''}
                onChange={(e) =>
                  onChange({ nameEn: e.target.value } as Partial<WorkKind>)
                }
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
                placeholder="VFX Shot Production"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                简称
              </label>
              <input
                type="text"
                value={(formData as WorkKind).shortName || ''}
                onChange={(e) =>
                  onChange({ shortName: e.target.value } as Partial<WorkKind>)
                }
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
                placeholder="VFX"
              />
            </div>
          </div>

          {/* 编码 */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              编码 (Code) <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={(formData as WorkKind).code || ''}
              onChange={(e) =>
                onChange({
                  code: e.target.value.toUpperCase(),
                } as Partial<WorkKind>)
              }
              disabled={!!editingItem}
              className={`w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 font-mono dark:text-white ${
                editingItem ? 'opacity-50 cursor-not-allowed' : ''
              }`}
              placeholder="SHOT_VFX"
            />
          </div>

          {/* 分组开关 */}
          <div className="flex items-center gap-3">
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={(formData as WorkKind).isGroup || false}
                onChange={(e) =>
                  onChange({ isGroup: e.target.checked } as Partial<WorkKind>)
                }
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 dark:peer-focus:ring-blue-800 rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-blue-600"></div>
            </label>
            <span className="text-sm text-gray-700 dark:text-gray-300">是否为分组节点</span>
          </div>

          {/* 行为控制 - 第一行 */}
          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-gray-200 dark:border-gray-700">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="requiresTimeSpan"
                checked={(formData as WorkKind).requiresTimeSpan || false}
                onChange={(e) =>
                  onChange({ requiresTimeSpan: e.target.checked } as Partial<WorkKind>)
                }
                className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500"
              />
              <label htmlFor="requiresTimeSpan" className="text-sm text-gray-700 dark:text-gray-300">
                必须有排期时间
              </label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="allowsTimeSpan"
                checked={(formData as WorkKind).allowsTimeSpan ?? true}
                onChange={(e) =>
                  onChange({ allowsTimeSpan: e.target.checked } as Partial<WorkKind>)
                }
                className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500"
              />
              <label htmlFor="allowsTimeSpan" className="text-sm text-gray-700 dark:text-gray-300">
                允许在时间轴展示
              </label>
            </div>
          </div>

          {/* 行为控制 - 第二行 */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="requiresProject"
                checked={(formData as WorkKind).requiresProject ?? true}
                onChange={(e) =>
                  onChange({ requiresProject: e.target.checked } as Partial<WorkKind>)
                }
                className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500"
              />
              <label htmlFor="requiresProject" className="text-sm text-gray-700 dark:text-gray-300">
                必须关联项目
              </label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="requiresAssignee"
                checked={(formData as WorkKind).requiresAssignee ?? true}
                onChange={(e) =>
                  onChange({ requiresAssignee: e.target.checked } as Partial<WorkKind>)
                }
                className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500"
              />
              <label htmlFor="requiresAssignee" className="text-sm text-gray-700 dark:text-gray-300">
                必须分配执行人
              </label>
            </div>
          </div>

          {/* 行为控制 - 第三行 */}
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isBillable"
              checked={(formData as WorkKind).isBillable ?? true}
              onChange={(e) =>
                onChange({ isBillable: e.target.checked } as Partial<WorkKind>)
              }
              className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500"
            />
            <label htmlFor="isBillable" className="text-sm text-gray-700 dark:text-gray-300">
              参与财务核算
            </label>
          </div>

          {/* 扩展表映射 */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              关联明细表类型
            </label>
            <select
              value={(formData as WorkKind).detailTableCode || ''}
              onChange={(e) =>
                onChange({
                  detailTableCode: (e.target.value as DetailTableCode) || null,
                } as Partial<WorkKind>)
              }
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
            >
              {DETAIL_TABLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* 默认排期天数 */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              默认排期天数
            </label>
            <input
              type="number"
              min="0"
              value={(formData as WorkKind).defaultDurationDays || ''}
              onChange={(e) =>
                onChange({
                  defaultDurationDays: e.target.value ? parseInt(e.target.value) : undefined,
                } as Partial<WorkKind>)
              }
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
              placeholder="7"
            />
          </div>

          {/* 排序 */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              排序 (Sort)
            </label>
            <input
              type="number"
              value={(formData as WorkKind).sort || 0}
              onChange={(e) =>
                onChange({
                  sort: parseInt(e.target.value) || 0,
                } as Partial<WorkKind>)
              }
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
              placeholder="0"
            />
            <p className="mt-1 text-xs text-gray-400">数字越小越靠前</p>
          </div>
        </>
      )}
      renderNameColumn={(item: WorkKind) => {
        const level = item.level || 0;
        return (
          <div
            className="flex items-center gap-3"
            style={{ paddingLeft: level > 0 ? `${level * 24}px` : undefined }}
          >
            {level > 0 && <div className="w-4 h-px bg-gray-300 dark:bg-gray-600 shrink-0" />}
            <div
              className="w-2 h-2 rounded-full shrink-0 shadow-sm"
              style={{ backgroundColor: item.color || DEFAULT_COLORS.itemColor }}
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium text-gray-900 dark:text-white text-sm">
                  {item.name}
                </span>
                {item.isGroup && (
                  <span className="text-xs px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded">
                    分组
                  </span>
                )}
              </div>
              <div className="text-xs text-gray-400 font-mono mt-0.5">
                {item.code}
              </div>
            </div>
          </div>
        );
      }}
    />
  );
};
