/**
 * VendorPanel 顶部 Header 组件
 * 职责：显示项目统计、创建按钮
 */
import React from 'react';
import { Plus } from 'lucide-react';
import type { Project } from '@/shared/types';
import type { ProjectStats } from './types';

interface VendorPanelHeaderProps {
  selectedProject: Project | undefined;
  projectStats: ProjectStats;
  onCreateTask: () => void;
  selectedProjectId: string;
}

export function VendorPanelHeader({
  selectedProject,
  projectStats,
  onCreateTask,
  selectedProjectId,
}: VendorPanelHeaderProps) {
  return (
    <div className="px-8 py-5 flex items-center justify-between gap-4 border-b border-surface-border dark:border-gray-800 bg-surface-elevated shrink-0 z-40 shadow-sm">
      <div className="flex items-center gap-4 flex-1">
        {selectedProject && (
          <div className="flex items-center gap-6 animate-in fade-in slide-in-from-left-4">
            <div className="flex flex-col">
              <span className="text-[10px] text-text-muted uppercase font-bold tracking-wider">外包总支出</span>
              <span className="text-2xl font-mono font-bold text-text-base">¥{(projectStats.totalCost / 10000).toFixed(2)}w</span>
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] text-text-muted uppercase font-bold tracking-wider">交付环节</span>
              <span className="text-2xl font-bold text-text-base">{projectStats.count} <span className="text-sm font-normal text-text-muted">项</span></span>
            </div>
          </div>
        )}
      </div>

      <button
        onClick={onCreateTask}
        disabled={!selectedProjectId}
        className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold text-white shadow-lg transition-all active:scale-95 ${selectedProjectId ? 'bg-black hover:bg-gray-800 shadow-surface-border' : 'bg-neutral-pale cursor-not-allowed shadow-none'}`}
      >
        <Plus size={18} />
        新增外包流水
      </button>
    </div>
  );
}
