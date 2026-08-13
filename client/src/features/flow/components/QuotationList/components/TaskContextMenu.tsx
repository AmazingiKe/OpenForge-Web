import React from 'react';
import { createPortal } from 'react-dom';
import { Edit3, Trash2 } from 'lucide-react';

interface TaskContextMenuProps {
  menu: { id: string; x: number; y: number };
  menuRef: React.RefObject<HTMLDivElement>;
  onEdit: (taskId: string) => void;
  onDelete: (taskId: string) => void;
}

/** 行级「更多」菜单：编辑 / 删除（createPortal 到 body，避开表格裁剪） */
export function TaskContextMenu({ menu, menuRef, onEdit, onDelete }: TaskContextMenuProps) {
  return createPortal(
    <div
      ref={menuRef}
      className="fixed z-[9999] w-36 bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-100 dark:border-gray-700 overflow-hidden animate-in fade-in duration-100"
      style={{ left: menu.x, top: menu.y }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={(e) => {
          e.stopPropagation();
          onEdit(menu.id);
        }}
        className="w-full text-left px-4 py-3 text-xs hover:bg-blue-50 dark:hover:bg-blue-900/20 flex items-center gap-2.5 text-gray-700 dark:text-gray-200 transition-colors"
      >
        <Edit3 size={14} className="text-blue-500" /> 编辑任务
      </button>
      <div className="h-px bg-gray-50 dark:bg-gray-700"></div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDelete(menu.id);
        }}
        className="w-full text-left px-4 py-3 text-xs hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-2.5 text-red-600 transition-colors"
      >
        <Trash2 size={14} /> 删除任务
      </button>
    </div>,
    document.body
  );
}
