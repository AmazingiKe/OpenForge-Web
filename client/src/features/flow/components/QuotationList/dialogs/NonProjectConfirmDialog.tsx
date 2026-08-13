/**
 * 非项目任务确认弹窗
 * 职责: 危险操作二次确认 - 非项目任务添加
 * 场景: 用户添加未关联项目的任务时进行确认
 * 可替换性: 可被通用确认弹窗组件替换
 */

import React, { memo } from 'react';
import type { NonProjectConfirmDialogProps } from './types';

export const NonProjectConfirmDialog = memo<NonProjectConfirmDialogProps>(({
  isOpen,
  onClose,
  onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface-elevated dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in duration-200 p-6 text-center">
        <h3 className="text-lg font-bold text-text-base dark:text-white mb-2">
          确认添加非项目任务?
        </h3>
        <p className="text-sm text-text-muted dark:text-gray-400 mb-6">
          检测到未关联项目。此任务将计入公司级运营成本 (Overhead)。
        </p>
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 border border-surface-border dark:border-gray-700 text-text-secondary dark:text-gray-300 rounded-xl hover:bg-surface-base dark:hover:bg-gray-700 font-bold text-sm transition-colors"
          >
            返回修改
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-2.5 rounded-xl font-bold text-sm text-white bg-black dark:bg-white dark:text-black hover:opacity-90 transition-all shadow-lg"
          >
            确认添加
          </button>
        </div>
      </div>
    </div>
  );
});

NonProjectConfirmDialog.displayName = 'NonProjectConfirmDialog';
