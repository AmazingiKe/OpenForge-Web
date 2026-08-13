import React from 'react';
import { createPortal } from 'react-dom';
import type { BasicCategory } from '@/shared/types';

interface StatusInlinePopoverProps {
  editing: { id: string; x: number; y: number };
  popoverRef: React.RefObject<HTMLDivElement>;
  taskStatusCategories: BasicCategory[];
  onSelect: (taskId: string, statusId: string) => void;
}

/** 行内状态编辑浮层：点击状态单元格弹出，选择即写回（createPortal 定位，避开表格裁剪） */
export function StatusInlinePopover({
  editing,
  popoverRef,
  taskStatusCategories,
  onSelect,
}: StatusInlinePopoverProps) {
  return createPortal(
    <div
      ref={popoverRef}
      className="fixed z-[9999] w-32 bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-100 dark:border-gray-700 py-1 animate-in fade-in duration-100"
      style={{ left: editing.x, top: editing.y }}
      onClick={(e) => e.stopPropagation()}
    >
      {[...taskStatusCategories].sort((a, b) => a.sort - b.sort).map((s) => (
        <button
          key={s.id}
          onClick={() => onSelect(editing.id, s.id)}
          className="w-full text-left px-3 py-2 text-[10px] font-bold hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300"
        >
          {s.name}
        </button>
      ))}
    </div>,
    document.body
  );
}
