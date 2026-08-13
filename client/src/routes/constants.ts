/**
 * 路由常量与辅助函数
 * 职责：统一管理所有路由路径，避免魔法字符串
 * 场景：navigate、Link、重定向等所有路由跳转
 * 可替换性：如需调整 URL 结构，仅需修改此文件
 */

// ==================== 基础路由 ====================

export const ROUTES = {
  HOME: '/',
  AUTH_LOGIN: '/auth/login',
  AUTH_REGISTER: '/auth/register',

  // 主模块
  FLOW: '/flow',
  ASSET: '/asset',
  PIPELINE: '/pipeline',
  DCC: '/dcc',
  ADFLOW: '/adflow',
  ADFLOW_PROJECT: '/adflow/project/:uuid',
  SETTINGS: '/settings',

  // 个人中心 (/account/*) - 个人专属, 任意登录用户可访问
  ACCOUNT: '/account',
  ACCOUNT_HOME: '/account/home',
  ACCOUNT_INFO: '/account/info',
  ACCOUNT_SECURITY: '/account/security',
  ACCOUNT_PREFERENCES: '/account/preferences',
  ACCOUNT_SESSIONS: '/account/sessions',

  // Salvage 模块
  SALVAGE: '/salvage',
  SALVAGE_PROJECT: '/salvage/projects/:projectId',
  SALVAGE_ARCHIVE: '/salvage/archive',
  SALVAGE_ARCHIVE_JOB: '/salvage/archive/:jobId',
  SALVAGE_DIRSCAN: '/salvage/dir-scan',
  SALVAGE_ACTIVITY: '/salvage/activity',
  // Salvage 运行配置并入全局 Settings 的第三组（与 类型管理 / 大模型管理 同级）
  SALVAGE_SETTINGS: '/settings/salvage-config',

  // Flow 动态路由模板
  FLOW_VIEW: '/flow/:view',
  FLOW_WORK_UNITS_CATEGORY: '/flow/work-units/:category',
  FLOW_FINANCIAL_TAB: '/flow/financial/:tab',
  FLOW_PROJECT: '/flow/p/:projectId',
  FLOW_VIEW_PROJECT: '/flow/:view/p/:projectId',
  FLOW_WORK_UNITS_CATEGORY_PROJECT: '/flow/work-units/:category/p/:projectId',
  FLOW_FINANCIAL_TAB_PROJECT: '/flow/financial/:tab/p/:projectId',
} as const;

// ==================== Flow 视图 ID ====================

export const FLOW_VIEWS = [
  'status',
  'timeline',
  'vendors',
  'work-units',
  'financial',
  'projects',
  'team',
  'debug',
] as const;

export type FlowView = (typeof FLOW_VIEWS)[number];

export const DEFAULT_FLOW_VIEW: FlowView = 'status';

// 支持项目上下文（URL 带 projectId）的视图
export const VIEWS_WITH_PROJECT_CONTEXT: FlowView[] = [
  'status',
  'timeline',
  'vendors',
  'work-units',
  'financial',
  'projects',
  'team',
  'debug',
]

/**
 * 判断视图是否支持项目上下文
 */
export function viewSupportsProjectContext(view: FlowView): boolean {
  return VIEWS_WITH_PROJECT_CONTEXT.includes(view);
}

// ==================== 任务分类 ====================

export const WORK_UNIT_CATEGORIES = [
  'production',
  'outsource',
  'general',
  'extra',
] as const;

export type WorkUnitCategory = (typeof WORK_UNIT_CATEGORIES)[number];

export const DEFAULT_WORK_UNIT_CATEGORY: WorkUnitCategory = 'production';

// ==================== Financial Tabs ====================

export const FINANCIAL_TABS = ['total', 'project'] as const;

export type FinancialTab = (typeof FINANCIAL_TABS)[number];

export const DEFAULT_FINANCIAL_TAB: FinancialTab = 'total';

// ==================== 辅助函数 ====================

/**
 * 生成 Flow 视图路径
 * @example flowViewPath('timeline') => '/flow/timeline'
 * @example flowViewPath('status', 'abc-123') => '/flow/status/p/abc-123'
 */
export function flowViewPath(view: FlowView, projectId?: string): string {
  const base = `/flow/${view}`;
  return projectId ? `${base}/p/${projectId}` : base;
}

/**
 * 生成任务分类路径
 * @example flowWorkUnitsCategoryPath('production') => '/flow/work-units/production'
 * @example flowWorkUnitsCategoryPath('outsource', 'abc-123') => '/flow/work-units/outsource/p/abc-123'
 */
export function flowWorkUnitsCategoryPath(
  category: WorkUnitCategory,
  projectId?: string
): string {
  const base = `/flow/work-units/${category}`;
  return projectId ? `${base}/p/${projectId}` : base;
}

/**
 * 生成 Flow 项目上下文路径
 * @example flowProjectPath('abc-123') => '/flow/p/abc-123'
 */
export function flowProjectPath(projectId: string): string {
  return `/flow/p/${projectId}`;
}

/**
 * 生成 Financial tab 路径
 * @example flowFinancialTabPath('total') => '/flow/financial/total'
 * @example flowFinancialTabPath('project', 'abc-123') => '/flow/financial/project/p/abc-123'
 */
export function flowFinancialTabPath(
  tab: FinancialTab,
  projectId?: string
): string {
  const base = `/flow/financial/${tab}`;
  return projectId ? `${base}/p/${projectId}` : base;
}

// ==================== 校验函数 ====================

/**
 * 校验是否为合法 Flow 视图
 */
export function isValidFlowView(view: string): view is FlowView {
  return FLOW_VIEWS.includes(view as FlowView);
}

/**
 * 校验是否为合法任务分类
 */
export function isValidWorkUnitCategory(
  category: string
): category is WorkUnitCategory {
  return WORK_UNIT_CATEGORIES.includes(category as WorkUnitCategory);
}

/**
 * 校验是否为合法 Financial Tab
 */
export function isValidFinancialTab(tab: string): tab is FinancialTab {
  return FINANCIAL_TABS.includes(tab as FinancialTab);
}

/**
 * 生成 AdFlow 项目深链路径
 * @example adflowProjectPath('uuid-xxx') => '/adflow/project/uuid-xxx'
 */
export function adflowProjectPath(projectId: string): string {
  return `/adflow/project/${projectId}`;
}

/**
 * 校验是否为合法 UUID（简易版）
 */
export function isValidUUID(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    id
  );
}
