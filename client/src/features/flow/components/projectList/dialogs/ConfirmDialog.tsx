/**
 * 确认对话框
 * - delete：需输入项目名称二次确认
 * - archive / restore：直接点确认，无输入
 */
import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { ConfirmDialogState } from '../types';

interface ConfirmDialogProps {
    confirmState: ConfirmDialogState;
    onClose: () => void;
    onConfirm: () => void;
    onInputChange: (input: string) => void;
    getConfirmText: () => string;
}

const DIALOG_CONFIG = {
    delete: {
        iconClass: 'bg-rose-50 text-rose-500',
        title: '确认永久删除?',
        desc: '此操作不可逆。删除后，所有关联的镜头、排期和成本数据将永久丢失。',
        confirmLabel: '确认删除',
    },
    archive: {
        iconClass: 'bg-amber-50 text-amber-500',
        title: '确认归档项目?',
        desc: '归档后项目将移至历史库，数据保留但不再显示在活跃列表。',
        confirmLabel: '确认归档',
    },
    restore: {
        iconClass: 'bg-indigo-50 text-indigo-500',
        title: '确认恢复项目?',
        desc: '项目将从历史库移回活跃列表，恢复正常显示。',
        confirmLabel: '确认恢复',
    },
};

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
    confirmState,
    onClose,
    onConfirm,
    onInputChange,
    getConfirmText,
}) => {
    if (!confirmState.isOpen || !confirmState.project) return null;

    const config = DIALOG_CONFIG[confirmState.mode];
    const isDeleteMode = confirmState.mode === 'delete';
    const canConfirm = !isDeleteMode || confirmState.input === getConfirmText();

    return (
        <div className="fixed inset-0 z-[110] bg-black/40 flex items-center justify-center p-4">
            <div className="bg-surface-elevated rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in duration-200 p-8 text-center">
                <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${config.iconClass}`}>
                    <AlertTriangle size={32} />
                </div>
                <h3 className="text-xl font-bold text-text-base mb-2">{config.title}</h3>
                <p className="text-sm text-text-secondary mb-6 leading-relaxed">{config.desc}</p>

                {isDeleteMode && (
                    <div className="text-left mb-6 bg-surface-base p-4 rounded-2xl">
                        <label className="block text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">
                            请输入以确认:{' '}
                            <span className="select-all font-mono text-text-base bg-surface-elevated border border-surface-border px-1.5 rounded ml-1">
                                {getConfirmText()}
                            </span>
                        </label>
                        <input
                            type="text"
                            value={confirmState.input}
                            onChange={(e) => onInputChange(e.target.value)}
                            className="w-full bg-surface-elevated border-2 border-surface-border rounded-xl px-4 py-2.5 text-sm focus:border-indigo-500 focus:outline-none transition-all font-medium"
                            placeholder="Type exactly to confirm..."
                            autoFocus
                        />
                    </div>
                )}

                <div className="flex gap-3">
                    <button
                        onClick={onClose}
                        className="flex-1 py-3.5 border border-surface-border text-text-secondary rounded-2xl hover:bg-surface-base font-bold text-sm transition-colors"
                    >
                        取消
                    </button>
                    <button
                        onClick={onConfirm}
                        disabled={!canConfirm}
                        className={`flex-1 py-3.5 rounded-2xl font-bold text-sm text-white transition-all shadow-lg ${
                            canConfirm ? 'bg-black hover:bg-gray-800' : 'bg-surface-base cursor-not-allowed text-text-muted'
                        }`}
                    >
                        {config.confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
};
