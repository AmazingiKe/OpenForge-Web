import React from 'react';
import { ChevronRight, ChevronDown, FolderOpen } from 'lucide-react';
import type { DisplayTask } from '../types';

interface ProjectGroupSectionProps {
  projName: string;
  taskCount: number;
  totalCost: number;
  isCollapsed: boolean;
  onToggleProject: () => void;
  subGroups: Record<string, DisplayTask[]>;
  renderSubGroup: (sub: string, subTasks: DisplayTask[]) => React.ReactNode;
}

/** "所有项目"视图下的项目级分组段（项目 Header + 内部子类分组） */
export function ProjectGroupSection({
  projName,
  taskCount,
  totalCost,
  isCollapsed,
  onToggleProject,
  subGroups,
  renderSubGroup,
}: ProjectGroupSectionProps) {
  return (
    <div className="space-y-3">
      {/* 项目级 Header */}
      <div
        className="px-6 py-3 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-600 flex items-center justify-between cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors shadow-sm"
        onClick={onToggleProject}
      >
        <div className="flex items-center gap-3">
          {isCollapsed ? (
            <ChevronRight size={18} className="text-gray-400" />
          ) : (
            <ChevronDown size={18} className="text-gray-400" />
          )}
          <FolderOpen size={18} className="text-blue-500" />
          <span className="font-black text-gray-900 dark:text-white text-base">
            {projName}
          </span>
          <span className="text-gray-400 text-sm font-normal">
            ({taskCount})
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">项目总成本</span>
          <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
            ¥{Math.round(totalCost).toLocaleString()}
          </span>
        </div>
      </div>

      {/* 项目展开：内部子类分组 */}
      {!isCollapsed && (
        <div className="pl-4 space-y-3">
          {(Object.entries(subGroups) as [string, DisplayTask[]][]).map(
            ([sub, subTasks]) => renderSubGroup(sub, subTasks)
          )}
        </div>
      )}
    </div>
  );
}
