/**
 * ProjectList 组件类型定义
 * 职责：定义 ProjectList 相关的所有类型与接口
 */

import type { Project, WorkUnitView, User, UserRate } from '@/shared/types';

export interface ProjectListProps {
    workUnitViews: WorkUnitView[];
    projects: Project[];
    users: User[];
    userRates: UserRate[];
    onAddProject: (project: Project) => void;
    onUpdateProject: (project: Project) => void;
    onToggleStatus: (projectId: string) => void;
    onDeleteProject: (projectId: string) => void;
    onToggleFavorite: (projectId: string) => void;
    onJumpToProject: (projectId: string) => void;
    onJumpToWorkUnits: (projectId: string) => void;
    onJumpToFinancial: (projectId: string) => void;
    onJumpToFinancialTotal: (projectId: string) => void;
    favorites: string[];
}

export interface ProjectFormData {
    name: string;
    code: string;
    projectTypeId: string;
    oaCode: string;
    budget: number;
    isActive: boolean;
    createdAt: string;
    startDate: string;
    deliveryDate: string;
    pmLeadIds: string[];
    pdLeadIds: string[];
}

export interface ConfirmDialogState {
    isOpen: boolean;
    mode: 'archive' | 'restore' | 'delete';
    project: Project | null;
    input: string;
}

export interface HealthStatus {
    label: string;
    color: string;
}

export interface ProjectCosts {
    internalCost: number;
    externalCost: number;
    displaySpent: number;
    percentUsed: number;
}
