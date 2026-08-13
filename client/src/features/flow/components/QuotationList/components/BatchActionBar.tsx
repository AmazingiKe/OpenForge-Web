import React from 'react';
import { CheckCircle2, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { BasicCategory } from '@/shared/types';

interface BatchActionBarProps {
  count: number;
  statusMenuRef: React.RefObject<HTMLDivElement>;
  isStatusMenuOpen: boolean;
  onToggleStatusMenu: () => void;
  taskStatusCategories: BasicCategory[];
  onStatusUpdate: (statusId: string) => void;
  onBatchEdit: () => void;
  onBatchDelete: () => void;
}

/** 底部浮动批量操作条：选中态下出现，修改状态 / 批量编辑 / 批量删除 */
export function BatchActionBar({
  count,
  statusMenuRef,
  isStatusMenuOpen,
  onToggleStatusMenu,
  taskStatusCategories,
  onStatusUpdate,
  onBatchEdit,
  onBatchDelete,
}: BatchActionBarProps) {
  return (
    <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 transition-opacity duration-150" style={{ pointerEvents: 'auto' }}>
      <div className="bg-black/90 dark:bg-white/95 backdrop-blur shadow-2xl rounded-2xl px-6 py-4 flex items-center gap-6 border border-white/10 dark:border-black/10">
        <div className="flex items-center gap-2 border-r border-white/20 dark:border-black/10 pr-6">
          <span className="bg-blue-500 text-white text-[10px] font-bold px-2 py-1 rounded-full">
            {count}
          </span>
          <span className="text-sm font-bold text-white dark:text-black">
            已选择项
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative" ref={statusMenuRef}>
            <button
              onClick={onToggleStatusMenu}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-white/70 dark:text-black/70 hover:text-white dark:hover:text-black hover:bg-white/10 dark:hover:bg-black/5 rounded-lg transition-all"
            >
              <CheckCircle2 size={16} /> 修改状态
            </button>
            {isStatusMenuOpen && (
              <div className="absolute bottom-full mb-2 left-0 w-32 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 py-1 z-50 animate-in fade-in duration-100 origin-bottom-left">
                {taskStatusCategories.sort((a, b) => a.sort - b.sort).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => onStatusUpdate(s.id)}
                    className="w-full text-left px-3 py-2 text-[10px] font-bold hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300"
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={onBatchEdit}
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-white/70 dark:text-black/70 hover:text-white dark:hover:text-black hover:bg-white/10 dark:hover:bg-black/5 rounded-lg transition-all"
          >
            <SlidersHorizontal size={16} /> 批量编辑
          </button>

          <button
            onClick={onBatchDelete}
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-rose-400 hover:text-rose-300 dark:hover:text-rose-200 transition-colors"
            title="删除 (Del)"
          >
            <Trash2 size={16} /> 批量删除
          </button>
        </div>
      </div>
    </div>
  );
}
