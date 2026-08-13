/**
 * 批量编辑弹窗
 * 职责: 批量修改多任务属性（项目、状态、负责人、日期、节假日设置）
 * 场景: 用户选中多个任务后点击"批量编辑"按钮时显示
 * 可替换性: 可独立扩展更多批量编辑字段
 */

import React, { memo } from 'react';
import { X, Edit3, Eraser } from 'lucide-react';
import { UserSearchSelect } from '@/shared/components/UserSearchSelect';
import { DateRangeFieldWithHalfDay } from '@/shared/components/date/DateRangeFieldWithHalfDay';
import type { BatchEditDialogProps } from './types';

export const BatchEditDialog = memo<BatchEditDialogProps>(({
  isOpen,
  onClose,
  selectedCount,
  currentCategory,
  values,
  onChange,
  onConfirm,
  onClear,
  projects,
  taskStatuses,
  formResources,
  workKinds,
  errors,
}) => {
  if (!isOpen) return null;

  const handleClear = () => {
    onClear();
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface-elevated dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in duration-200 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-surface-border dark:border-gray-700 flex justify-between items-center bg-surface-base dark:bg-gray-800/50">
          <h3 className="font-bold text-text-base dark:text-white flex items-center gap-2">
            <Edit3 size={18} />
            批量修改 {selectedCount} 个任务
          </h3>
          <div className="flex items-center gap-2">
            <button
              onClick={handleClear}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-text-muted hover:text-text-secondary dark:text-gray-400 dark:hover:text-gray-200 bg-surface-elevated dark:bg-gray-700 border border-surface-border dark:border-gray-600 rounded-lg hover:bg-surface-base dark:hover:bg-gray-600 transition-colors"
              title="清除所有输入"
            >
              <Eraser size={14} />
              清除
            </button>
            <button
              onClick={onClose}
              className="text-text-muted hover:text-text-secondary dark:hover:text-gray-300 p-1 rounded-lg hover:bg-surface-base dark:hover:bg-gray-700 transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6 overflow-y-auto custom-scrollbar">
          {errors && Object.keys(errors).length > 0 && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-3 space-y-1">
              {Object.entries(errors).map(([k, msg]) => (
                <p key={k} className="text-xs text-red-600 dark:text-red-400 font-medium">{msg}</p>
              ))}
            </div>
          )}
          <div className="space-y-4">
            {/* Project Field */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-text-muted dark:text-gray-400 uppercase">归属项目</label>
              <select
                value={values.projectId || ''}
                onChange={(e) => onChange({ projectId: e.target.value })}
                className="w-full bg-surface-elevated dark:bg-gray-900 border border-surface-border dark:border-gray-700 rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 transition-all dark:text-white"
              >
                <option value="">(保持不变)</option>
                {projects.filter(p => p.isActive).map(p => (
                  <option key={p.id} value={p.id}>{p.code} - {p.name}</option>
                ))}
              </select>
            </div>

            {/* Status Field */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-text-muted dark:text-gray-400 uppercase">状态</label>
              <select
                value={values.status || ''}
                onChange={(e) => onChange({ status: e.target.value })}
                className="w-full bg-surface-elevated dark:bg-gray-900 border border-surface-border dark:border-gray-700 rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 transition-all dark:text-white"
              >
                <option value="">(保持不变)</option>
                {taskStatuses.sort((a, b) => a.sort - b.sort).map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            {/* WorkKind Field - 业务子类 */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-text-muted dark:text-gray-400 uppercase">业务子类</label>
              <select
                value={values.workKindId || ''}
                onChange={(e) => onChange({ workKindId: e.target.value })}
                className="w-full bg-surface-elevated dark:bg-gray-900 border border-surface-border dark:border-gray-700 rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 transition-all dark:text-white"
              >
                <option value="">(保持不变)</option>
                {workKinds.map(k => (
                  <option key={k.id} value={k.id}>{k.name}</option>
                ))}
              </select>
            </div>

            {/* User Field */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-text-muted dark:text-gray-400 uppercase">
                {currentCategory === 'Outsource' ? '供应商' : '负责人'}
              </label>
              <UserSearchSelect
                users={formResources}
                value={values.userId || ''}
                onChange={(id) => onChange({ userId: id })}
                placeholder="(保持不变)"
              />
            </div>

            {/* Date Fields */}
            <div>
              <DateRangeFieldWithHalfDay
                label="日期范围"
                value={{
                  start: values.startDate || '',
                  startHalfDay: 'AM',
                  end: values.endDate || '',
                  endHalfDay: 'PM'
                }}
                onChange={(range) => {
                  onChange({
                    startDate: range.start,
                    endDate: range.end
                  });
                }}
                startLabel="(保持不变)"
                endLabel="(保持不变)"
              />
            </div>

            {/* Non-Project Expense - 仅对内部事务和额外开支显示 */}
            {(currentCategory === 'General' || currentCategory === 'Extra') && (
              <div className="border-t border-surface-border dark:border-gray-700 pt-4 mt-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div>
                      <span className="text-xs font-bold text-text-muted dark:text-gray-400 uppercase">非项目支出</span>
                      <p className="text-xs text-text-disabled dark:text-gray-500">开启后，将移除项目归属</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* 三态切换：null=保持不变, true=开启, false=关闭 */}
                    <select
                      value={values.isNonProjectExpense === null || values.isNonProjectExpense === undefined ? '' : values.isNonProjectExpense ? 'true' : 'false'}
                      onChange={(e) => {
                        const val = e.target.value;
                        onChange({ isNonProjectExpense: val === '' ? null : val === 'true' });
                      }}
                      className="bg-surface-elevated dark:bg-gray-900 border border-surface-border dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 transition-all dark:text-white"
                    >
                      <option value="">(保持不变)</option>
                      <option value="true">开启</option>
                      <option value="false">关闭</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-surface-border dark:border-gray-700 bg-surface-base/50 dark:bg-gray-800/50 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 border border-surface-border dark:border-gray-700 text-text-secondary dark:text-gray-300 rounded-xl hover:bg-surface-base dark:hover:bg-gray-700 font-bold text-sm transition-colors"
          >
            取消
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-3 rounded-xl font-bold text-sm text-white bg-black dark:bg-white dark:text-black hover:opacity-90 transition-all shadow-lg"
          >
            应用修改
          </button>
        </div>
      </div>
    </div>
  );
});

BatchEditDialog.displayName = 'BatchEditDialog';
