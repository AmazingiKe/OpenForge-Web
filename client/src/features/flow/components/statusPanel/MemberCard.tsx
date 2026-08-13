/**
 * 单个成员卡片
 */
import React from 'react';
import { addDays } from 'date-fns';
import type { TeamMemberStatus } from './types';
import type { WorkUnitView } from '@/shared/types';
import { overlapsAnySpan } from './utils';
// 休假余额展示已暂时关闭，相关导入一并注释
// import { useState, useEffect } from 'react';
// import { api } from '@/shared/api/client';

interface MemberCardProps {
  member: TeamMemberStatus;
  currentWeekStart: Date;
  workUnitViews: WorkUnitView[];
  getCareerLevelById: (id: string) => { name: string } | undefined;
  onMemberClick: (userId: string) => void;
}

export function MemberCard({
  member,
  currentWeekStart,
  workUnitViews,
  getCareerLevelById,
  onMemberClick,
}: MemberCardProps) {
  // 休假余额展示已暂时关闭
  // const [vacationDays, setVacationDays] = useState<number | null>(null);
  //
  // useEffect(() => {
  //   const loadVacationData = async () => {
  //     try {
  //       const wecomUserId = await api.vacation.getWeComUserId(member.id);
  //       if (wecomUserId) {
  //         const vacData = await api.vacation.getVacationSummary(wecomUserId);
  //         setVacationDays(vacData.days ?? null);
  //       }
  //     } catch {
  //       setVacationDays(null);
  //     }
  //   };
  //   loadVacationData();
  // }, [member.id]);

  const taskCount = workUnitViews.filter((v) => {
    if (v.unit.assigneeId !== member.id) return false;
    // 逐段判定周交集：多段任务的空档周不计数
    return overlapsAnySpan(v, currentWeekStart, addDays(currentWeekStart, 7));
  }).length;

  const VitalityIcon = member.vitality.icon;

  return (
    <div
      onClick={() => onMemberClick(member.id)}
      className="bg-surface-elevated rounded-3xl p-6 border border-surface-border shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all group relative overflow-hidden cursor-pointer"
    >
      <div
        className={`absolute top-0 right-0 w-12 h-12 bg-gradient-to-bl opacity-10 ${
          member.avgLoad > 1.5
            ? 'from-rose-500 to-transparent'
            : member.avgLoad > 1.1
            ? 'from-purple-500 to-transparent'
            : member.avgLoad > 0.6
            ? 'from-blue-500 to-transparent'
            : 'from-emerald-500 to-transparent'
        }`}
      ></div>

      <div className="flex items-center justify-between mb-6 relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-surface-elevated flex items-center justify-center overflow-hidden shadow-sm ring-2 ring-surface-elevated">
            {member.avatar ? (
              <img
                src={member.avatar}
                className="w-full h-full object-cover grayscale dark:opacity-80 group-hover:grayscale-0 transition-all"
                alt=""
              />
            ) : (
              <span className="text-sm font-bold text-text-muted">
                {member.name?.slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <div className="font-bold text-text-base leading-tight">
                {member.name}
              </div>
              {/* 休假余额展示已暂时关闭
              {vacationDays !== null && (
                <span className="text-xs font-medium text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 px-1.5 py-0.5 rounded">
                  {vacationDays.toFixed(1)}天假
                </span>
              )}
              */}
            </div>
            <div className="text-[10px] text-text-muted font-bold uppercase tracking-wider">
              {getCareerLevelById(member.levelId)?.name || member.levelId}
            </div>
          </div>
        </div>
        <div
          className={`w-10 h-10 rounded-2xl ${member.vitality.bg} flex items-center justify-center ${member.vitality.color} shadow-sm ring-2 ring-surface-elevated`}
        >
          <VitalityIcon size={20} />
        </div>
      </div>

      <div className="space-y-4 relative z-10">
        <div className="flex justify-between items-end">
          <span className="text-[10px] font-bold text-text-muted uppercase">
            平均带宽
          </span>
          <span
            className={`text-xs font-bold font-mono ${
              member.avgLoad > 1.5 ? 'text-rose-500' : 'text-text-base'
            }`}
          >
            {Math.round(member.avgLoad * 100)}%
          </span>
        </div>
        <div className="w-full bg-surface-base h-2 rounded-full overflow-hidden flex gap-0.5 p-0.5">
          {member.weekLoad.map((load, i) => (
            <div
              key={i}
              className={`h-full rounded-full flex-1 transition-all duration-500 ${
                load > 1.5
                  ? 'bg-rose-500'
                  : load > 1.1
                  ? 'bg-purple-400'
                  : load > 0.6
                  ? 'bg-blue-400'
                  : load > 0
                  ? 'bg-emerald-400'
                  : 'bg-gray-200 dark:bg-gray-600 opacity-30'
              }`}
              title={`Day ${i + 1}: ${Math.round(load * 100)}%`}
            />
          ))}
        </div>
        <div className="flex items-center justify-between text-[10px] text-text-muted font-bold">
          <span className={member.vitality.color}>{member.vitality.label}</span>
          <span>{taskCount} 个任务</span>
        </div>
      </div>
    </div>
  );
}
