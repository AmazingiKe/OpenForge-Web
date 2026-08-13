import React, { useEffect } from 'react';
import { Trash2 } from 'lucide-react';

/** 删除模式：span=只移除时间段（软删可撤销，任务保留）/ unit=删除整个任务（唯一定义，Timeline 引用） */
export type TaskDeleteMode = 'span' | 'unit';

export interface TaskDeleteDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    taskName?: string;
    count?: number; // Support batch delete message
    /** 删除模式：默认 unit 保持既有「删任务」语义 */
    mode?: TaskDeleteMode;
}

/** 按模式取标题文案 */
function getTitle(mode: TaskDeleteMode, count: number): string {
    if (mode === 'span') {
        if (count > 1) {
            return `确认移除 ${count} 个时间段?`;
        }
        return '确定要移除此时间段吗？';
    }
    if (count > 1) {
        return `确认删除 ${count} 个任务?`;
    }
    return '确定要删除此任务吗？';
}

export const TaskDeleteDialog: React.FC<TaskDeleteDialogProps> = ({ isOpen, onClose, onConfirm, taskName, count = 1, mode = 'unit' }) => {
    useEffect(() => {
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        if (isOpen) {
            window.addEventListener('keydown', handleEsc);
        }
        return () => window.removeEventListener('keydown', handleEsc);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[110] bg-black/40 flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={onClose}>
            <div className="bg-surface-elevated rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-200 p-8 text-center" onClick={(e) => e.stopPropagation()}>
                <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6 bg-rose-50 dark:bg-rose-900/30 text-rose-500">
                    <Trash2 size={32} />
                </div>

                <h3 className="text-xl font-bold text-text-base mb-2">
                    {getTitle(mode, count)}
                </h3>

                {mode === 'span' ? (
                    <p className="text-sm text-text-secondary mb-8 leading-relaxed">
                        {taskName ? (
                            <>您即将移除任务 <span className="font-bold text-text-base">{taskName}</span> 的一个时间段。</>
                        ) : null}
                        <br />
                        移除后任务本身保留，可在任务列表中查看；此操作可撤销 (Ctrl+Z)。
                    </p>
                ) : (
                    <p className="text-sm text-text-secondary mb-8 leading-relaxed">
                        {taskName ? (
                            <>您即将删除任务 <span className="font-bold text-text-base">{taskName}</span>。</>
                        ) : '此操作无法撤销。'}
                        <br />
                        删除后，关联的工时和成本数据将永久丢失。
                    </p>
                )}

                <div className="flex gap-3">
                    <button
                        onClick={onClose}
                        className="flex-1 py-3.5 border border-surface-border text-text-secondary rounded-2xl hover:bg-surface-base font-bold text-sm transition-colors"
                    >
                        取消
                    </button>
                    <button
                        onClick={() => {
                            onConfirm();
                            onClose();
                        }}
                        className="flex-1 py-3.5 rounded-2xl font-bold text-sm text-white bg-rose-600 hover:bg-rose-700 transition-all shadow-lg shadow-rose-200 dark:shadow-rose-900/30"
                    >
                        {mode === 'span' ? '确认移除' : '确认删除'}
                    </button>
                </div>
            </div>
        </div>
    );
};
