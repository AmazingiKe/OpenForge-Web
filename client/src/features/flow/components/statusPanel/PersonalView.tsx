/**
 * 个人模式整块布局
 */
import React from 'react';
import type { User, Project } from '@/shared/types';
import { PersonalStateCard } from './PersonalStateCard';
import { ResponsibleProjectsCard } from './ResponsibleProjectsCard';
import { AIInsightCard } from './AIInsightCard';
import { LoadCurveChart } from './LoadCurveChart';
import { PriorityTaskList } from './PriorityTaskList';
import type { WeeklyTask } from './PriorityTaskList';

interface PersonalStatsData {
  weeklyLoadScore: number;
  energyStatus: 'Balanced' | 'Tight' | 'Risk';
  aiTone?: 'positive' | 'neutral' | 'warning';
  aiAdvice?: string;
  activeProjects: Project[];
  weeklyTasks: WeeklyTask[];
}

interface PersonalViewProps {
  currentUser: User | undefined;
  personalStats: PersonalStatsData | null;
  statusAdviceResults: Array<{ content: string; tone: string }>;
  statusAdviceLoading: boolean;
  statusAdviceError: string | null;
  personalChartData: Array<{
    name: string;
    fullDate: string;
    score: number;
    activeTasks?: Array<{ name: string; project?: string }>;
  }>;
  STATUS_MAP: Record<string, string>;
  projects: Project[];
  getDepartmentById: (id: string) => { nameCn: string } | undefined;
  getCareerLevelById: (id: string) => { name: string } | undefined;
}

export function PersonalView({
  currentUser,
  personalStats,
  statusAdviceResults,
  statusAdviceLoading,
  statusAdviceError,
  personalChartData,
  STATUS_MAP,
  projects,
  getDepartmentById,
  getCareerLevelById,
}: PersonalViewProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="lg:col-span-1 space-y-6">
        <PersonalStateCard
          currentUser={currentUser}
          personalStats={personalStats}
          getDepartmentById={getDepartmentById}
          getCareerLevelById={getCareerLevelById}
        />
        <ResponsibleProjectsCard
          activeProjects={personalStats?.activeProjects ?? []}
        />
      </div>

      <div className="lg:col-span-2 space-y-6">
        <AIInsightCard
          statusAdviceResults={statusAdviceResults}
          statusAdviceLoading={statusAdviceLoading}
          statusAdviceError={statusAdviceError}
          personalStats={personalStats}
        />
        <LoadCurveChart data={personalChartData} />
        <PriorityTaskList
          weeklyTasks={personalStats?.weeklyTasks ?? []}
          projects={projects}
          STATUS_MAP={STATUS_MAP}
        />
      </div>
    </div>
  );
}
