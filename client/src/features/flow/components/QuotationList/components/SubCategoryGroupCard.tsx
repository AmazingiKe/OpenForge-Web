import React from 'react';
import { ChevronRight, ChevronDown, Clapperboard, Layers } from 'lucide-react';
import type { DisplayTask, TaskCategory, SortField, SortDirection } from '../types';
import { SUBTYPE_LABELS } from '../constants';
import { SortHeader } from './SortHeader';

interface SubCategoryGroupCardProps {
  sub: string;
  subTasks: DisplayTask[];
  currentCategory: TaskCategory;
  isCollapsed: boolean;
  onToggleGroup: () => void;
  groupTotalCost: number;
  workKindDisplayNameByKey: Map<string, string>;
  /** 本组是否有选中项（决定全选/取消文案） */
  hasAnySelected: boolean;
  onToggleSelectGroup: () => void;
  sortField: SortField | null;
  sortDirection: SortDirection;
  onSortToggle: (field: SortField) => void;
  renderBody: (subTasks: DisplayTask[]) => React.ReactNode;
}

/** 业务子类分组卡片（Header + 表格） */
export function SubCategoryGroupCard({
  sub,
  subTasks,
  currentCategory,
  isCollapsed,
  onToggleGroup,
  groupTotalCost,
  workKindDisplayNameByKey,
  hasAnySelected,
  onToggleSelectGroup,
  sortField,
  sortDirection,
  onSortToggle,
  renderBody,
}: SubCategoryGroupCardProps) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-hidden transition-all">
      <div
        className="px-6 py-4 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex items-center justify-between cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700/50"
        onClick={onToggleGroup}
      >
        <div className="flex items-center gap-2">
          {isCollapsed ? (
            <ChevronRight size={16} className="text-gray-400" />
          ) : (
            <ChevronDown size={16} className="text-gray-400" />
          )}
          <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2 capitalize">
            {currentCategory === 'Production' ? (
              <Clapperboard size={16} className="text-indigo-500" />
            ) : (
              <Layers size={16} className="text-gray-400" />
            )}
            {currentCategory === 'Production' ? (
              <span className="flex items-center gap-1.5">
                {sub}
              </span>
            ) : (currentCategory === 'General' || currentCategory === 'Extra') ? (
              workKindDisplayNameByKey.get(sub) || sub
            ) : (
              SUBTYPE_LABELS[sub] || sub
            )}{' '}
            <span className="text-gray-400 dark:text-gray-500 font-normal">
              ({subTasks.length})
            </span>
          </h3>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">分组总成本</span>
            <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
              ¥{Math.round(groupTotalCost).toLocaleString()}
            </span>
          </div>

          {!isCollapsed && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelectGroup();
              }}
              className="text-xs text-blue-600 dark:text-blue-400 font-bold hover:underline"
            >
              {hasAnySelected ? '取消选择' : '全选本组'}
            </button>
          )}
        </div>
      </div>

      {!isCollapsed && (
        <div className="overflow-x-auto min-h-[100px]">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="bg-white dark:bg-gray-800">
                <th className="px-6 py-3 w-12 text-center"></th>
                <SortHeader field="name" label="任务名称" sortField={sortField} sortDirection={sortDirection} onSortToggle={onSortToggle} />
                <SortHeader field="userId" label={currentCategory === 'Outsource' ? "供应商" : "艺术家"} sortField={sortField} sortDirection={sortDirection} onSortToggle={onSortToggle} />
                <SortHeader field="startDate" label="排期" sortField={sortField} sortDirection={sortDirection} onSortToggle={onSortToggle} />
                <SortHeader field="status" label="状态" className="text-center justify-center" sortField={sortField} sortDirection={sortDirection} onSortToggle={onSortToggle} />
                <SortHeader field="duration" label={
                  currentCategory === 'Extra' || currentCategory === 'Outsource' ? "数量" :
                  currentCategory === 'General' ? "工作时间" : "工期"
                } sortField={sortField} sortDirection={sortDirection} onSortToggle={onSortToggle} />
                <SortHeader field="revenue" label={
                  currentCategory === 'Extra' ? "金额" :
                  currentCategory === 'Outsource' ? "单价" : "成本"
                } sortField={sortField} sortDirection={sortDirection} onSortToggle={onSortToggle} />
                {(currentCategory === 'Extra' || currentCategory === 'Outsource') && (
                  <th className="px-4 py-3 text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center">总金额</th>
                )}
                <th className="px-4 py-3"></th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-50 dark:divide-gray-700">
              {renderBody(subTasks)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
