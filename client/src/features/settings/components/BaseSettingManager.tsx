/**
 * BaseSettingManager 通用设置管理器
 * 统一所有设置页面的UI和交互逻辑
 */

import React from 'react';
import { Plus, Check, X, Edit2, Trash2 } from 'lucide-react';
import { BaseItem, TreeItem, getBadgeStyle, DESIGN_TOKENS, SettingApi } from '../types';
import { useSettingManager } from '../hooks/useSettingManager';
import { SettingFormModal } from './SettingFormModal';
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors';

interface BaseSettingManagerProps<T extends BaseItem> {
  title: string;
  description: string;
  addButtonText?: string;
  api: SettingApi<T>;
  enableTree?: boolean;
  onRefresh?: () => Promise<void>;
  /**
   * 自定义表单字段
   * 返回额外的表单字段，会和基础字段一起显示
   */
  renderExtraFields?: (props: {
    formData: Partial<T>;
    onChange: (data: Partial<T>) => void;
    items: T[];
    editingItem?: T;
  }) => React.ReactNode;
  /**
   * 自定义名称列渲染
   */
  renderNameColumn?: (item: T) => React.ReactNode;
  /**
   * 空状态
   */
  emptyState?: React.ReactNode;
}

export function BaseSettingManager<T extends BaseItem>({
  title,
  description,
  addButtonText = '添加',
  api,
  enableTree = false,
  onRefresh,
  renderExtraFields,
  renderNameColumn,
  emptyState,
}: BaseSettingManagerProps<T>) {
  const {
    items,
    loading,
    isModalOpen,
    editingItem,
    deleteConfirmId,
    treeData,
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
  } = useSettingManager<T>({
    api,
    enableTree,
    onRefresh,
  });

  // 默认渲染名称列
  const defaultRenderNameColumn = (item: T) => {
    const badgeStyle = getBadgeStyle(item.color);
    const level = enableTree ? (item as unknown as TreeItem).level || 0 : 0;

    return (
      <div
        className="flex items-center gap-3"
        style={{ paddingLeft: level > 0 ? `${level * 24}px` : undefined }}
      >
        {level > 0 && <div className="w-4 h-px bg-neutral-pale shrink-0" />}
        <div
          className="w-2 h-2 rounded-full shrink-0 shadow-sm"
          style={{ backgroundColor: badgeStyle.style.color || item.color || DEFAULT_COLORS.itemColor }}
        />
        <div className="flex-1 min-w-0">
          <input
            className="font-medium text-text-base bg-transparent border-none p-0 focus:ring-0 focus:outline-none w-full hover:bg-primary/5 rounded px-1 -ml-1 transition-colors text-sm"
            value={item.name}
            onChange={(e) => {
              // 仅本地更新，不触发父级回调
            }}
            onBlur={(e) => handleInlineUpdate(item.id, 'name' as keyof T, e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          {'code' in item && (item as any).code && (
            <div className="text-xs text-text-muted font-mono mt-0.5">{String((item as any).code)}</div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col">
      {/* 标题栏 */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h3 className="text-lg font-bold text-text-base">{title}</h3>
          <p className="text-sm text-text-muted mt-1">{description}</p>
        </div>
        <button
          onClick={openCreateModal}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors shadow-sm ${DESIGN_TOKENS.button.primary}`}
        >
          <Plus size={16} />
          {addButtonText}
        </button>
      </div>

      {/* 表格容器 */}
      <div className="bg-surface-elevated rounded-xl border border-surface-border shadow-sm flex flex-col">
        {loading ? (
          <div className="flex-1 flex items-center justify-center p-12">
            <div className="w-8 h-8 border-2 border-neutral-pale border-t-primary rounded-full animate-spin" />
          </div>
        ) : items.length === 0 ? (
          emptyState || (
            <div className="flex-1 flex flex-col items-center justify-center text-text-muted p-8">
              <div className="w-16 h-16 bg-surface-base rounded-full flex items-center justify-center mb-4">
                <svg className="w-8 h-8 opacity-20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                </svg>
              </div>
              <p>暂无数据</p>
            </div>
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse table-fixed">
              <thead className={DESIGN_TOKENS.table.header}>
                <tr>
                  <th className={`px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b ${DESIGN_TOKENS.table.border} w-[40%]`}>
                    名称
                  </th>
                  <th className={`px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b ${DESIGN_TOKENS.table.border} text-right  w-[60%]`}>
                    排序
                  </th>
                  <th className={`px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b ${DESIGN_TOKENS.table.border} text-right  w-[10%]`}>
                    状态
                  </th>
                  <th className={`px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b ${DESIGN_TOKENS.table.border} text-right w-[140px]`}>
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {(enableTree ? treeData : items).map((item) => (
                  <tr key={item.id} className="hover:bg-surface-base/50 transition-colors group">
                    {/* 名称列 */}
                    <td className="px-6 py-4">
                      {(renderNameColumn || defaultRenderNameColumn)(item)}
                    </td>
                    {/* 排序列 */}
                    <td className="px-6 py-4 text-sm text-gray-500 font-mono text-right">
                      {item.sort}
                    </td>
                    {/* 状态列 */}
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => toggleItemActive(item)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full w-fit transition-all ${item.isActive ? DESIGN_TOKENS.status.active : DESIGN_TOKENS.status.inactive}`}
                      >
                        {item.isActive ? <Check size={12} /> : <X size={12} />}
                        {item.isActive ? '启用' : '停用'}
                      </button>
                    </td>
                    {/* 操作列 */}
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button onClick={() => openEditModal(item)} className="p-1.5 text-text-muted hover:text-text-base rounded transition-colors">
                          <Edit2 size={16} />
                        </button>
                        {deleteConfirmId === item.id ? (
                          <div className="flex items-center gap-2 animate-in fade-in slide-in-from-right-2 duration-200">
                            <button onClick={() => handleDelete(item.id)} className="text-xs bg-red-600 text-white px-2 py-1 rounded hover:bg-red-700">确认</button>
                            <button onClick={cancelDelete} className="text-xs bg-neutral-light text-text-secondary px-2 py-1 rounded hover:bg-neutral-pale">取消</button>
                          </div>
                        ) : (
                          <button onClick={() => confirmDelete(item.id)} className="p-1.5 text-text-muted hover:text-danger rounded transition-colors">
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 表单弹窗：条件挂载 + key 重挂，确保编辑切换 / 关闭重开都拿到干净 formData */}
      {isModalOpen && (
        <SettingFormModal
          key={editingItem?.id ?? '__create__'}
          isOpen={isModalOpen}
          title={editingItem ? `编辑${title}` : `新建${title}`}
          editingItem={editingItem}
          buildInitialFormData={buildInitialFormData}
          items={items}
          onClose={closeModal}
          onConfirm={handleSubmit}
          renderExtraFields={renderExtraFields}
        />
      )}
    </div>
  );
}
