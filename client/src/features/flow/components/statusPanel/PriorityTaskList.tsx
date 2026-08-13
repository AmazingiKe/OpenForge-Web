/**
 * 本周任务清单（按截止时间排序）
 */
import React from 'react';
import { format } from 'date-fns';
import { LayoutList, Clock } from 'lucide-react';
import type { Project } from '@/shared/types';
import type { WorkUnitView } from '@/shared/types';

export interface WeeklyTask extends WorkUnitView {
  deadline: Date;
  isUrgent: boolean;
}

interface PriorityTaskListProps {
  weeklyTasks: WeeklyTask[];
  projects: Project[];
  STATUS_MAP: Record<string, string>;
}

export function PriorityTaskList({
  weeklyTasks,
  projects,
  STATUS_MAP,
}: PriorityTaskListProps) {
  return (
    <div className="bg-surface-elevated rounded-3xl p-6 border border-surface-border shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <h4 className="text-sm font-bold text-text-base flex items-center gap-2">
          <LayoutList size={16} className="text-text-muted" /> 本周任务清单
        </h4>
        <span className="text-[10px] text-text-muted bg-surface-base px-2 py-1 rounded-full">
          按截止时间排序
        </span>
      </div>

      <div className="space-y-2 max-h-[300px] overflow-y-auto custom-scrollbar pr-1">
        {weeklyTasks.map((t) => (
          <div
            key={t.unit.id}
            className={`flex items-center justify-between p-3 rounded-xl border transition-all ${
              t.unit.statusId === 'DELIVERED'
                ? 'bg-surface-base border-surface-border opacity-60'
                : t.isUrgent
                ? 'bg-amber-50 border-amber-100 hover:border-amber-200'
                : 'bg-surface-elevated border-surface-border hover:border-gray-300'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-2 h-2 rounded-full ${
                  t.unit.statusId === 'DELIVERED'
                    ? 'bg-emerald-400'
                    : t.isUrgent
                    ? 'bg-amber-500 animate-pulse'
                    : 'bg-blue-400'
                }`}
              ></div>
              <div>
                <div className="text-sm font-bold text-text-base">
                  {t.unit.name}
                </div>
                <div className="text-[10px] text-text-muted flex items-center gap-2">
                  <span>
                    {projects.find((p) => p.id === t.unit.projectId)?.name ||
                      '内部项目'}
                  </span>
                  {t.isUrgent && (
                    <span className="text-amber-600 font-bold flex items-center gap-1">
                      <Clock size={10} /> 截止临近
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-mono font-bold text-text-secondary">
                {format(t.deadline, 'MM/dd')}
              </div>
              <div
                className={`text-[10px] px-1.5 py-0.5 rounded inline-block mt-1 ${
                  t.unit.statusId === 'DELIVERED'
                    ? 'bg-emerald-100 text-emerald-700'
                    : t.unit.statusId === 'WORK_IN_PROGRESS'
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-surface-base text-text-muted'
                }`}
              >
                {STATUS_MAP[t.unit.statusId] || t.unit.statusId}
              </div>
            </div>
          </div>
        ))}
        {(!weeklyTasks || weeklyTasks.length === 0) && (
          <div className="text-center py-8 text-text-muted text-xs italic">
            本周暂无任务安排
          </div>
        )}
      </div>
    </div>
  );
}
