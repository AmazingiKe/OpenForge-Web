/**
 * PipelineStepManager - 项目流程环节管理（重构版）
 * 使用 BaseSettingManager 架构，代码量从 400+ 行减少到 100 行
 *
 * 职责：管理生产流水线中的标准环节（资产、动画、灯光等）
 * 场景：SettingsPage 中流程环节标签页
 * 可替换性：可通过 renderExtraFields 和 renderNameColumn 扩展
 */

import React from 'react';
import api, { generateUUID } from '@/shared/api/client';
import { PipelineStep } from '@/shared/types';
import { BaseSettingManager } from './BaseSettingManager';
import type { TreeItem } from '../types';
import { TreeParentPicker } from '@/shared/components/TreeParentPicker';
import type { MultiSelectItem } from '@/shared/components/MultiSelectDialog';

// 扩展 TreeItem 定义流程环节特有的字段
interface PipelineStepExtended extends TreeItem {
  code: string;
  shorten?: string;
  nameEn?: string;
  isGroup: boolean;
  materializedPath: string;
  isSystem: boolean;
  icon?: string;
}

export const PipelineStepManager: React.FC = () => {
  // API 包装 - 适配 BaseSettingManager 需要的 SettingApi 接口
  const pipelineStepApi = {
    getAll: api.pipelineSteps.getAll,
    create: (data: Partial<PipelineStepExtended>) =>
      api.pipelineSteps.create({
        ...data,
        id: generateUUID(),
      } as PipelineStep),
    update: (id: string, data: Partial<PipelineStepExtended>) =>
      api.pipelineSteps.update(id, data),
    delete: api.pipelineSteps.delete,
  };

  return (
    <BaseSettingManager<PipelineStepExtended>
      title="项目流程环节 (Pipeline Steps)"
      description="管理生产流水线中的标准环节，如资产、动画、灯光等。"
      addButtonText="添加环节"
      api={pipelineStepApi}
      enableTree={true}
      // 流程环节特有的额外字段
      renderExtraFields={({ formData, onChange, items, editingItem }) => (
        <>
          {/* 编码和缩写 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                编码 (Code)
              </label>
              <input
                type="text"
                required
                value={(formData as PipelineStepExtended).code || ''}
                onChange={(e) =>
                  onChange({
                    code: e.target.value.toUpperCase(),
                  } as Partial<PipelineStepExtended>)
                }
                disabled={!!editingItem}
                className={`w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 font-mono dark:text-white ${
                  editingItem ? 'opacity-50 cursor-not-allowed' : ''
                }`}
                placeholder="ASSETS"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                缩写 (Shorten)
              </label>
              <input
                type="text"
                value={(formData as PipelineStepExtended).shorten || ''}
                onChange={(e) =>
                  onChange({
                    shorten: e.target.value.toUpperCase(),
                  } as Partial<PipelineStepExtended>)
                }
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 font-mono dark:text-white"
                placeholder="AST"
              />
            </div>
          </div>

          {/* 上级环节 → 复用通用 TreeParentPicker（单选 + 分组可选 + 自动排除自身后代） */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              上级环节
            </label>
            <TreeParentPicker
              items={items as unknown as MultiSelectItem[]}
              editingItemId={editingItem?.id}
              value={(formData as PipelineStepExtended).parentId ?? null}
              onChange={(parentId) =>
                onChange({ parentId } as Partial<PipelineStepExtended>)
              }
              title="选择上级环节"
              placeholder="（无 - 顶级环节）"
              searchPlaceholder="搜索环节名称或编码..."
              emptyText="暂无可选环节"
            />
          </div>

          {/* 排序 */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
              排序 (Sort)
            </label>
            <input
              type="number"
              value={(formData as PipelineStepExtended).sort || 0}
              onChange={(e) =>
                onChange({
                  sort: parseInt(e.target.value) || 0,
                } as Partial<PipelineStepExtended>)
              }
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:text-white"
              placeholder="0"
            />
            <p className="mt-1 text-xs text-gray-400">数字越小越靠前</p>
          </div>
        </>
      )}
      // 自定义名称列显示缩写和分组标识
      renderNameColumn={(item: PipelineStepExtended) => {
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
              style={{ backgroundColor: item.color || 'var(--color-neutral-fallback)' }}
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium text-gray-900 dark:text-white text-sm">
                  {item.name}
                </span>
                {item.shorten && (
                  <span className="text-[10px] px-1.5 py-0.5 bg-gray-100 dark:bg-gray-700 text-gray-500 rounded font-mono">
                    {item.shorten}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      }}
    />
  );
};
