/**
 * 单字段批量编辑弹窗（旧版兼容）
 * 职责: 旧版单字段快捷编辑（兼容保留）
 * 场景: 快速批量修改负责人、开始日期或结束日期
 * 可替换性: 未来可被更复杂的批量编辑替代
 */

import React, { memo } from 'react';
import { UserSearchSelect } from '@/shared/components/UserSearchSelect';
import type { BulkEditValueDialogProps, BulkEditField } from './types';

interface FieldConfig {
  label: string;
  inputType: 'user' | 'date';
}

const FIELD_CONFIG: Record<BulkEditField, FieldConfig> = {
  userId: { label: '负责人', inputType: 'user' },
  startDate: { label: '开始日期', inputType: 'date' },
  endDate: { label: '结束日期', inputType: 'date' },
};

export const BulkEditValueDialog = memo<BulkEditValueDialogProps>(({
  isOpen,
  onClose,
  field,
  value,
  onValueChange,
  onConfirm,
  formResources,
  error,
}) => {
  if (!isOpen || !field) return null;

  const config = FIELD_CONFIG[field];

  return (
    <div className="fixed inset-0 z-[100] bg-black/20 flex items-center justify-center p-4">
      <div className="bg-surface-elevated dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in duration-200 p-6">
        <h3 className="text-lg font-bold text-text-base dark:text-white mb-4">
          批量修改 {config.label}
        </h3>

        {config.inputType === 'user' ? (
          <UserSearchSelect
            users={formResources}
            value={value}
            onChange={onValueChange}
          />
        ) : (
          <input
            type="date"
            value={value}
            onChange={(e) => onValueChange(e.target.value)}
            className="w-full bg-surface-base dark:bg-gray-900 border border-surface-border dark:border-gray-700 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 dark:text-white"
          />
        )}
        {error && <p className="text-xs text-red-500 mt-2">{error}</p>}

        <div className="flex gap-3 mt-6">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 border border-surface-border dark:border-gray-700 text-text-secondary dark:text-gray-300 rounded-xl hover:bg-surface-base dark:hover:bg-gray-700 font-bold text-sm transition-colors"
          >
            取消
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-2.5 rounded-xl font-bold text-sm text-white bg-black dark:bg-white dark:text-black hover:opacity-90 transition-all shadow-lg"
          >
            应用修改
          </button>
        </div>
      </div>
    </div>
  );
});

BulkEditValueDialog.displayName = 'BulkEditValueDialog';
