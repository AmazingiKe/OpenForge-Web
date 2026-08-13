/**
 * 团队模式整块布局
 */
import React from 'react';
import type { TeamMemberStatus } from './types';
import { TeamSummaryCards } from './TeamSummaryCards';
import { VitalityPieChart } from './VitalityPieChart';
import { DepartmentSection } from './DepartmentSection';

interface VitalityMetrics {
  score: number;
  label: string;
  color: string;
  pieData: Array<{ name: string; value: number; color: string }>;
}

interface TeamViewProps {
  aggregateSummary: { total: number; busy: number; efficient: number; crunch: number; relaxed: number };
  vitalityMetrics: VitalityMetrics;
  groupedTeamStats: Record<string, TeamMemberStatus[]>;
  getDeptStyle: (deptId: string) => {
    dot: string;
    dotStyle: React.CSSProperties;
    text: string;
    textStyle: Record<string, unknown>;
  };
  getDepartmentById: (id: string) => { nameCn: string } | undefined;
  getCareerLevelById: (id: string) => { name: string } | undefined;
  handleMemberClick: (userId: string) => void;
  currentWeekStart: Date;
  workUnitViews: import('@/shared/types').WorkUnitView[];
}

export function TeamView({
  aggregateSummary,
  vitalityMetrics,
  groupedTeamStats,
  getDeptStyle,
  getDepartmentById,
  getCareerLevelById,
  handleMemberClick,
  currentWeekStart,
  workUnitViews,
}: TeamViewProps) {
  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="bg-surface-elevated rounded-3xl p-8 border border-surface-border shadow-sm space-y-8">
        <TeamSummaryCards aggregateSummary={aggregateSummary} />

        <div className="pt-4 border-t border-surface-border">
          <VitalityPieChart
            pieData={vitalityMetrics.pieData}
            score={vitalityMetrics.score}
            label={vitalityMetrics.label}
            color={vitalityMetrics.color}
          />
        </div>
      </div>

      {(Object.entries(groupedTeamStats) as [string, TeamMemberStatus[]][]).map(
        ([deptId, deptStats]) => {
          const style = getDeptStyle(deptId);
          const dept = getDepartmentById(deptId);
          const deptName = dept ? dept.nameCn : deptId;

          return (
            <DepartmentSection
              key={deptId}
              deptId={deptId}
              deptName={deptName}
              deptStats={deptStats}
              style={style}
              currentWeekStart={currentWeekStart}
              workUnitViews={workUnitViews}
              getCareerLevelById={getCareerLevelById}
              onMemberClick={handleMemberClick}
            />
          );
        }
      )}
    </div>
  );
}
