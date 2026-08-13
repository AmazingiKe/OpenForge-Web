/**
 * WorkUnitList 模块类型定义
 */
import type {
  User,
  UserRate,
  Project,
  Vendor,
  WorkUnit,
  WorkUnitView,
  OutsourceDetail,
  ProductionDetail,
  InternalDetail,
  ExtraDetail,
} from '@/shared/types';
import type { TimeSpanCreateInput } from '@/shared/api/client';
import type { WorkUnitCategory } from '@/routes/constants';

export type TaskCategory = 'Production' | 'Outsource' | 'General' | 'Extra';

/** 父组件可传 currentCategory 或 activeCategory，二者等价，优先 activeCategory */
export interface WorkUnitListProps {
  workUnitViews: WorkUnitView[];
  users: User[];
  userRates: UserRate[];
  projects: Project[];
  vendors: Vendor[];
  selectedProjectId?: string | null;
  /** URL 驱动的当前分类 */
  currentCategory?: WorkUnitCategory;
  /** 与 currentCategory 等价，FlowDashboard 使用此名传参 */
  activeCategory?: WorkUnitCategory;
  /** 分类切换回调，由父组件通过 navigate 实现 */
  onCategoryChange?: (category: WorkUnitCategory) => void;
  /** 外部注入的初始搜索词（URL ?q= 跳转定位任务） */
  initialFilterText?: string;
  onAddWorkUnit: (
    unit: WorkUnit,
    detail: OutsourceDetail | ProductionDetail | InternalDetail | ExtraDetail,
    timeSpans?: TimeSpanCreateInput[]
  ) => void;
  onUpdateWorkUnit: (
    unit: Partial<WorkUnit>,
    detail: Partial<OutsourceDetail | ProductionDetail | InternalDetail | ExtraDetail>,
    timeSpans?: TimeSpanCreateInput[]
  ) => void;
  /** 排期附加集合 CRUD（时间是任务的附加项，独立于任务字段） */
  onAddTimeSpan?: (unitId: string, span: { startAt: string; endAt: string }) => void;
  onUpdateTimeSpan?: (unitId: string, spanId: string, span: { startAt: string; endAt: string }) => void;
  onRemoveTimeSpan?: (unitId: string, spanId: string) => void;
  onDeleteWorkUnit: (unitId: string) => void;
  /** 批量删除入口（可选）：未提供时回退到 forEach onDeleteWorkUnit 的旧路径 */
  onBulkDeleteWorkUnits?: (unitIds: string[]) => void;
  /** 手动刷新：触发全量对账，工具栏刷新按钮调用（可选，未提供时不渲染按钮） */
  onRefresh?: () => Promise<unknown> | void;
}

export type SortField =
  | 'name'
  | 'duration'
  | 'baseDuration'
  | 'cost'
  | 'revenue'
  | 'profit'
  | 'startDate'
  | 'endDate'
  | 'userId'
  | 'status';

export type SortDirection = 'asc' | 'desc' | null;

/** 内部展示用任务结构，从 WorkUnitView 提取；按 kindCode 一层分组，默认按 createdAt 排布 */
export interface DisplayTask {
  id: string;
  name: string;
  code?: string;
  parentCategory?: string;
  category: TaskCategory;
  subCategory?: string;
  kindCode: string;
  createdAt: string;
  updatedAt?: string;
  projectId?: string;
  userId?: string;
  startDate: string;
  endDate?: string;
  /** 半天颗粒度，从 timeSpans 解析 */
  startHalfDay?: 'AM' | 'PM';
  endHalfDay?: 'AM' | 'PM';
  duration: number;
  baseDuration?: number;
  status: string;
  _explicitCost?: number;
  revenue?: number;
  /** 排期聚合：全段 min(startAt)→max(endAt) + 段数，供排期列收起态显示 */
  scheduleSummary?: { minStart: string; maxEnd: string; count: number };
  workUnitView: WorkUnitView;
}
