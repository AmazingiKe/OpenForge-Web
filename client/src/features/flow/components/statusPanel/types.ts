/**
 * StatusPanel 组件类型定义
 * 职责：定义 StatusPanel 相关的所有类型与接口
 */

import type { User, WorkUnitView, Project } from '@/shared/types';

export interface StatusPanelProps {
  users: User[];
  workUnitViews: WorkUnitView[];
  projects: Project[];
  currentUserId: string;
}

export type PanelMode = 'me' | 'team';

export interface UserVitality {
  label: string;
  icon: any;
  color: string;
  bg: string;
  mood: string;
}

export interface TeamMemberStatus extends User {
  weekLoad: number[];
  avgLoad: number;
  vitality: UserVitality;
  metrics: {
    workloadScore: number;
    deadlinePressure: number;
    complexityScore: number;
    uncertainty: number;
    recoveryBuffer: number;
    efficiency: boolean;
  };
  classification: 'Relaxed' | 'Loaded' | 'Overloaded' | 'Efficient';
}

/** AI 状态建议 API 返回项 */
export interface StatusAdviceResult {
  id: string;
  user_id: string;
  week_start: string;
  content: string;
  tone: string;
  created_at: string;
}
