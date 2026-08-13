import type { Project, User, UserRate, WorkUnitView } from '@/shared/types';
import type { DonutDatum } from './charts/CostDonutChart';

/** 主组件入参 */
export interface FinancialCenterProps {
  workUnitViews: WorkUnitView[];
  projects: Project[];
  users: User[];
  userRates: UserRate[];
  selectedProjectId?: string; // 从 TopBar 传入的全局项目 ID
  activeTab?: TabView; // 从路由传入的当前 tab
  onTabChange?: (tab: TabView) => void; // tab 切换回调
  onSelectProject?: (projectId: string) => void; // 选中项目并跳转项目资金分析
  onJumpToShot?: (projectId: string, code: string) => void; // 按镜头 code 跳转任务面板定位制作任务
}

export type TabView = 'total' | 'project';
export type PeriodFilter = number | 'all' | 'H1' | 'H2';
/** 单年 vs 去年+今年 视图 */
export type ViewRangeMode = 'single' | 'combined';

/** 单项目四桶支出账本（labor=制作 / outsource=外包 / general=内部 / extra=额外） */
export interface ProjectKindExpense {
  labor: number;
  outsource: number;
  general: number;
  extra: number;
}

/** 项目支出明细行：四桶 + 合计 + 项目引用 */
export interface ProjectExpenseRow extends ProjectKindExpense {
  id: string;
  project?: Project;
  total: number;
}

/** TotalView 所需财务汇总结构 */
export interface TotalViewFinancials {
  income: number;
  topProjects: Array<{ id: string; project?: Project; amount: number; isCrossYear?: boolean }>;
  direct: {
    total: { labor: number; outsource: number; general: number; extra: number };
    totalActual: number;
    /** 各项目四桶支出明细（按合计降序），供总览及按类型的项目饼图共用 */
    byProject: ProjectExpenseRow[];
    /** 非项目消耗（公司级）按桶拆分；外包无公司级故不含 outsource */
    companyByKind: { labor: number; general: number; extra: number };
  };
  result: { grossProfit: number; grossMargin: number; netProfit: number; netMargin: number };
}

/** TotalView 所需年度统计 */
export interface TotalViewAnnualStats {
  total: number;
  h1: number;
  h2: number;
  chartData: Array<{ name: string; revenue: number; fill: string; isPrevYear?: boolean }>;
}

/** TotalView 所需支出可视化 */
export interface TotalViewExpenseViz {
  laborPct: number;
  outsourcePct: number;
  generalPct: number;
  extraPct: number;
  laborVal: number;
  outsourceVal: number;
  generalVal: number;
  extraVal: number;
  /** 总支出按项目维度的环形图：Top N 项目 + 「其他」聚合 + 「非项目消耗」 */
  projectPie: DonutDatum[];
  /** 制作（labor）按项目细分环形图 */
  productionPie: DonutDatum[];
  /** 外包（outsource）按项目细分环形图 */
  outsourcePie: DonutDatum[];
  /** 内部（general）按项目细分环形图 */
  internalPie: DonutDatum[];
  /** 额外（extra）按项目细分环形图 */
  extraPie: DonutDatum[];
}

export interface TotalViewProps {
  financials: TotalViewFinancials;
  annualStats: TotalViewAnnualStats;
  kindNameMap: Record<string, string>;
  expenseViz: TotalViewExpenseViz;
  viewRangeMode: ViewRangeMode;
  currentYear: number;
  currentQuarter: PeriodFilter;
  selectedMonth: number | 'all';
  monthsInQuarter: number[];
  todayQuarter: number;
  onSelectProject?: (projectId: string) => void; // 点击主要收入项目跳转项目资金分析
}

/** 项目资金分析视图所需单项目分析结果（与 useMemo projectAnalysis 结构一致） */
export interface ProjectAnalysisResult {
  project: Project;
  leads: { pm: User[]; pd: User[] };
  income: number;
  budget: number;
  remainingBudget: number;
  spent: number;
  production: {
    total: number;
    breakdown: Array<{ name: string; value: number; color: string }>;
  };
  /** 制作类成本按「镜头」(unit.code) 聚合，同 code 加总，降序；code 缺省归 UNCODED_SHOT_LABEL */
  productionShotsDetail: Array<{ code: string; cost: number; taskCount: number }>;
  outsource: {
    total: number;
    pctOfDirect: number;
    categoryData: Array<{ name: string; value: number; color: string }>;
    subtypeData: Array<{ name: string; value: number; color: string; opacity?: number }>;
    topItems: Array<{ key: string; name: string; value: number; colorName: string; category: string; catLabel: string }>;
  };
  generalExtra: { total: number; breakdown: Array<{ name: string; value: number; color: string }> };
  costBreakdown: { production: number; outsource: number; general: number; extra: number };
  currentMargin: number;
  forecastMargin: number;
  /** 预测最终毛利(额)，与 forecastMargin 同口径（燃尽外推 + 已排期底线取保守值） */
  forecastProfit: number;
  /** 结果预测计算明细：供视图展示推导过程，全部由 forecastCost 单点派生 */
  forecast: {
    committedCost: number;    // 已排期总成本(含未来段, 硬底线)
    incurredCost: number;     // 已发生成本(人力按段开始日归属; 外包/额外登记即发生)
    elapsedDays: number;      // 已过天数(夹在 0~totalDays)
    totalDays: number;        // 项目总天数
    timeProgress: number;     // 时间进度 0~1
    dailyBurn: number;        // 日均消耗 = 已发生 ÷ 已过天数
    burnForecastCost: number; // 燃尽外推 = 已发生 ÷ 时间进度
    forecastCost: number;     // 预测总成本 = max(已排期, 燃尽外推)
  };
  status: 'Normal' | 'Warning' | 'Risk';
}

export interface ProjectViewProps {
  projectAnalysis: ProjectAnalysisResult | null;
  kindNameMap: Record<string, string>;
  /** 点击镜头明细行按 code 跳转任务面板（「未编号」等非真实 code 由视图侧过滤） */
  onJumpToShot?: (code: string) => void;
}
