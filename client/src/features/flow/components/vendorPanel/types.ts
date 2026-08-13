/**
 * VendorPanel 组件类型定义
 * 职责：定义 VendorPanel 相关的所有类型与接口
 */

import type { User, Vendor, Project, WorkUnit, OutsourceDetail, WorkUnitView, BasicCategory } from '@/shared/types';

export interface VendorPanelProps {
  users: User[];
  vendors: Vendor[];
  projects: Project[];
  workUnitViews: WorkUnitView[];
  selectedProjectId?: string;
  onAddWorkUnit: (unit: WorkUnit, detail: OutsourceDetail) => void;
  onUpdateWorkUnit: (unit: Partial<WorkUnit>, detail: Partial<OutsourceDetail>) => void;
  onDeleteWorkUnit: (unitId: string) => void;
}

export interface OutsourceCategoryInfo {
  label: string;
  categoryLabel: string;
  color: string;
  categoryKey: string;
}

export interface ProjectStats {
  totalCost: number;
  totalDays: number;
  count: number;
}

export interface GroupedTasks {
  STUDIO: WorkUnitView[];
  ONSITE: WorkUnitView[];
}
