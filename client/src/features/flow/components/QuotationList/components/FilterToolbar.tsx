import React from 'react';
import { Search, Filter, RefreshCw, Layers, Plus, ChevronsUpDown, ChevronsDownUp, Briefcase } from 'lucide-react';
import type { PipelineStep, WorkKindCategory } from '@/shared/types';
import type { TaskCategory } from '../types';
import { CATEGORY_CONFIG } from '../constants';
import { getCategoryLabel } from '../utils';
import { QuickStepFilter } from './QuickStepFilter';

interface FilterToolbarProps {
  currentCategory: TaskCategory;
  workKindCategories: WorkKindCategory[];
  searchText: string;
  onSearchChange: (value: string) => void;
  pipelineSteps: PipelineStep[];
  selectedStepIds: Set<string>;
  onStepSelectionChange: (ids: Set<string>) => void;
  showProductionCollapse: boolean;
  isAllProductionCollapsed: boolean;
  onToggleAllCollapse: () => void;
  showRefresh: boolean;
  onRefresh: () => void;
  isRefreshing: boolean;
  onBatchCreate: () => void;
  /** 未选项目（全部项目视图）时禁用批量新建：批量建需明确归属项目 */
  batchCreateDisabled: boolean;
  onCreateNew: () => void;
  /** 局部「看全部」：跨项目分组展示全部任务（仅影响显示，不改新建归属） */
  showAllProjects: boolean;
  onToggleShowAllProjects: () => void;
}

/** 工具栏：搜索 + 高级筛选 + 环节快筛 + 一键折叠 + 刷新 + 批量新建 + 新建 */
export function FilterToolbar({
  currentCategory,
  workKindCategories,
  searchText,
  onSearchChange,
  pipelineSteps,
  selectedStepIds,
  onStepSelectionChange,
  showProductionCollapse,
  isAllProductionCollapsed,
  onToggleAllCollapse,
  showRefresh,
  onRefresh,
  isRefreshing,
  onBatchCreate,
  batchCreateDisabled,
  onCreateNew,
  showAllProjects,
  onToggleShowAllProjects,
}: FilterToolbarProps) {
  return (
    <div className="px-8 py-5 flex items-center justify-between gap-4 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 z-10 shadow-sm">
      <div className="flex items-center gap-2 max-w-md w-full">
        <div className="relative flex-1 group">
          <Search
            size={16}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-black dark:group-focus-within:text-white transition-colors"
          />
          <input
            type="text"
            placeholder="搜索任务名称、制作者..."
            value={searchText}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full pl-11 pr-4 py-2.5 bg-gray-50 dark:bg-gray-800 border-none rounded-xl text-sm outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/5 transition-all text-gray-900 dark:text-white"
          />
        </div>
        <button
          className="p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl text-gray-400 hover:text-black dark:hover:text-white transition-all border-none outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/5 active:scale-95"
          title="高级筛选"
        >
          <Filter size={18} />
        </button>
        {/* 环节快速筛选 - 仅 Production tab 显示 */}
        {currentCategory === 'Production' && (
          <QuickStepFilter
            pipelineSteps={pipelineSteps}
            selectedStepIds={selectedStepIds}
            onSelectionChange={onStepSelectionChange}
          />
        )}
        {/* 一键展开 / 折叠 - 仅 Production tab 显示 */}
        {currentCategory === 'Production' && showProductionCollapse && (
          <button
            type="button"
            onClick={onToggleAllCollapse}
            title={isAllProductionCollapsed ? '一键展开全部' : '一键折叠全部'}
            className="p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl text-gray-400 hover:text-black dark:hover:text-white transition-all border-none outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/5 active:scale-95"
          >
            {isAllProductionCollapsed ? <ChevronsUpDown size={18} /> : <ChevronsDownUp size={18} />}
          </button>
        )}
      </div>

      {/* Tool Shelf：所有项目切换 + 刷新（恒显示）+ 新建（外包 tab 不显示） */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleShowAllProjects}
          title={showAllProjects ? '仅看当前项目' : '显示所有项目'}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all active:scale-95 border ${
            showAllProjects
              ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
              : 'bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-transparent hover:text-black dark:hover:text-white'
          }`}
        >
          <Briefcase size={16} /> 所有项目
        </button>
        {showRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            title="刷新任务列表"
            className="p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl text-gray-400 hover:text-black dark:hover:text-white transition-all border-none outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/5 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw size={18} className={isRefreshing ? 'animate-spin' : ''} />
          </button>
        )}
        {currentCategory === 'Production' && (
          <button
            type="button"
            onClick={onBatchCreate}
            disabled={batchCreateDisabled}
            title={batchCreateDisabled ? '请先选择项目后再批量新建' : '批量新建制作任务'}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          >
            <Layers size={16} /> 批量新建
          </button>
        )}
        {currentCategory !== 'Outsource' && (
          <button
            onClick={onCreateNew}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold text-white shadow-lg transition-all active:scale-95 hover:brightness-110"
            style={{
              backgroundColor: `hsl(${CATEGORY_CONFIG[currentCategory].hue}, 80%, 45%)`,
              boxShadow: `0 10px 15px -3px hsla(${CATEGORY_CONFIG[currentCategory].hue}, 80%, 45%, 0.2)`
            }}
          >
            <Plus size={18} />
            新建{getCategoryLabel(currentCategory, workKindCategories)}
          </button>
        )}
      </div>
    </div>
  );
}
