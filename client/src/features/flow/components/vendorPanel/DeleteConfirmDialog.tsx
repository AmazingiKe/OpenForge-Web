/**
 * 删除确认对话框组件
 */
import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface DeleteConfirmDialogProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DeleteConfirmDialog({ isOpen, onConfirm, onCancel }: DeleteConfirmDialogProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface-elevated rounded-xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in duration-200 p-6 text-center">
        <div className="w-12 h-12 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
          <AlertTriangle size={24} />
        </div>
               <h3 className="text-lg font-bold text-text-base mb-2">确认删除?</h3>
        <p className="text-sm text-text-muted mb-6">删除后无法恢复该条外包流水记录。</p>
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 py-2.5 border border-surface-border text-text-secondary rounded-lg hover:bg-surface-base font-medium text-sm transition-colors">
            取消
          </button>
          <button onClick={onConfirm} className="flex-1 py-2.5 rounded-lg font-medium text-sm text-white bg-red-600 hover:bg-red-700 transition-all shadow-lg">
            确认删除
          </button>
        </div>
      </div>
    </div>
  );
}
