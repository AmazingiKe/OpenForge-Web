/**
 * 批量删除确认弹窗
 * 职责: 危险操作二次确认 - 批量删除任务
 * 场景: 用户选中多个任务后按 Delete 键或点击批量删除按钮时显示
 * 可替换性: 可被通用确认弹窗组件替换，但需保留任务数量显示
 */

import React, { memo } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { BatchDeleteConfirmDialogProps } from './types';

export const BatchDeleteConfirmDialog = memo<BatchDeleteConfirmDialogProps>(({
  isOpen,
  onClose,
  onConfirm,
  selectedCount,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-surface-elevated dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in duration-200 p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-12 bg-rose-50 dark:bg-rose-900/30 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-4">
          <AlertTriangle size={24} />
        </div>
        <h3 className="text-lg font-bold text-text-base dark:text-white mb-2">
          确认删除 {selectedCount} 个任务?
        </h3>
        <p className="text-sm text-text-muted dark:text-gray-400 mb-6">
          此操作无法撤销。删除后，关联的工时和成本数据将永久丢失。
        </p>
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 border border-surface-border dark:border-gray-700 text-text-secondary dark:text-gray-300 rounded-xl hover:bg-surface-base dark:hover:bg-gray-700 font-bold text-sm transition-colors"
          >
            取消
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-2.5 rounded-xl font-bold text-sm text-white bg-rose-600 hover:bg-rose-700 transition-all shadow-lg shadow-rose-500/30"
          >
            确认删除
          </button>
        </div>
      </div>
    </div>
  );
});

BatchDeleteConfirmDialog.displayName = 'BatchDeleteConfirmDialog';
