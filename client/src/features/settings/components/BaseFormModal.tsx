/**
 * 基础表单弹窗组件
 */

import React, { useEffect } from 'react';
import { X, Save } from 'lucide-react';

interface BaseFormModalProps {
  isOpen: boolean;
  title: string;
  confirmText?: string;
  cancelText?: string;
  confirmDisabled?: boolean;
  confirmLoading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  children: React.ReactNode;
}

export const BaseFormModal: React.FC<BaseFormModalProps> = ({
  isOpen,
  title,
  confirmText = '保存',
  cancelText = '取消',
  confirmDisabled = false,
  confirmLoading = false,
  onClose,
  onConfirm,
  children,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // 仅 ESC 或显式按钮可关闭：表单弹窗不响应遮罩点击，避免误触丢失输入
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface-overlay rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-surface-border flex justify-between items-center bg-surface-base">
          <h3 className="font-bold text-text-base">{title}</h3>
          <button onClick={onClose} className="text-text-muted hover:text-text-secondary">
            <X size={20} />
          </button>
        </div>
        <div className="p-6 max-h-[60vh] overflow-y-auto">{children}</div>
        <div className="px-6 py-4 border-t border-surface-border flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm font-bold text-text-secondary hover:bg-surface-base rounded-lg">
            {cancelText}
          </button>
          <button
            onClick={onConfirm}
            disabled={confirmDisabled || confirmLoading}
            className="px-6 py-2 bg-black text-white text-sm font-bold rounded-lg hover:opacity-90 flex items-center gap-2 disabled:opacity-50"
          >
            {confirmLoading ? (
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <Save size={16} />
            )}
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};
