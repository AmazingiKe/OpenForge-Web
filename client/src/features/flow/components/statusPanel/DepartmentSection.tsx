/**
 * 部门标题 + 成员卡片网格
 */
import React from 'react';
import type { TeamMemberStatus } from './types';
import { MemberCard } from './MemberCard';

interface DeptStyle {
  dot: string;
  dotStyle: React.CSSProperties;
  text: string;
  textStyle: Record<string, unknown>;
}

interface DepartmentSectionProps {
  deptId: string;
  deptName: string;
  deptStats: TeamMemberStatus[];
  style: DeptStyle;
  currentWeekStart: Date;
  workUnitViews: import('@/shared/types').WorkUnitView[];
  getCareerLevelById: (id: string) => { name: string } | undefined;
  onMemberClick: (userId: string) => void;
}

export function DepartmentSection({
  deptId,
  deptName,
  deptStats,
  style,
  currentWeekStart,
  workUnitViews,
  getCareerLevelById,
  onMemberClick,
}: DepartmentSectionProps) {
  return (
    <div key={deptId} className="space-y-6">
      <div className="flex items-center gap-3 pl-2">
        <div
          className={`w-3 h-3 rounded-full shadow-sm ${style.dot}`}
          style={style.dotStyle}
        ></div>
        <h3
          className={`text-xl font-bold uppercase tracking-wider ${style.text}`}
          style={style.textStyle as React.CSSProperties}
        >
          {deptName}
        </h3>
        <span className="px-2 py-0.5 bg-surface-elevated border border-surface-border rounded-full text-xs font-bold text-text-muted shadow-sm">
          {deptStats.length} 名成员
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {deptStats.map((u) => (
          <MemberCard
            key={u.id}
            member={u}
            currentWeekStart={currentWeekStart}
            workUnitViews={workUnitViews}
            getCareerLevelById={getCareerLevelById}
            onMemberClick={onMemberClick}
          />
        ))}
      </div>
    </div>
  );
}
