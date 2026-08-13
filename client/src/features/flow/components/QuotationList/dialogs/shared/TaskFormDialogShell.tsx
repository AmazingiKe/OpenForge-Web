/**
 * 任务表单弹框壳
 * 职责: 固定布局的弹框（遮罩、标题、关闭、可滚动内容区、底部提交按钮）
 */
import React from 'react';
import { X } from 'lucide-react';

export interface TaskFormDialogShellProps {
  title: string;
  onClose: () => void;
  submitLabel: string;
  submitClassName: string;
  onSubmit: () => void;
  children: React.ReactNode;
  /** 标题右侧内联内容（如制作环节选择器） */
  headerExtra?: React.ReactNode;
  /** 弹窗宽度：default=md，wide=2xl */
  size?: 'default' | 'wide';
}

export const TaskFormDialogShell: React.FC<TaskFormDialogShellProps> = ({
  title,
  onClose,
  submitLabel,
  submitClassName,
  onSubmit,
  children,
  headerExtra,
  size,
}) => {
  const isWide = (size ?? 'default') === 'wide';
  const maxWidthClass = isWide ? 'max-w-2xl' : 'max-w-md';
  const maxHeightClass = isWide ? 'max-h-[75vh]' : 'max-h-[75vh]';
  return (
    <div 
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className={`bg-surface-elevated dark:bg-gray-800 rounded-2xl shadow-2xl w-full ${maxWidthClass} overflow-hidden animate-in fade-in zoom-in duration-200 flex flex-col ${maxHeightClass}`}>
        <div className="px-6 py-4 border-b border-surface-border dark:border-gray-700 flex justify-between items-center bg-surface-base dark:bg-gray-800/50">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <h3 className="font-bold text-text-base dark:text-white shrink-0">
              {title}
            </h3>
            {headerExtra}
          </div>
          <button
            onClick={onClose}
            className="shrink-0 text-text-muted hover:text-text-secondary dark:hover:text-gray-300"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto custom-scrollbar">
          {children}

          <button
            onClick={onSubmit}
            className={`w-full py-3 rounded-xl font-bold text-sm text-white shadow-lg mt-2 transition-all active:scale-95 ${submitClassName}`}
          >
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
