/**
 * 路由 → 标签页标题 的唯一住所
 * 职责：集中定义每个路由的页面名，并提供自动设置 document.title 的机制
 * 场景：MainLayout 调用 useRouteTitle()，切路由自动更新为「页面名 版本号」
 * 可替换性：改名只动顶部 ROUTE_TITLES / FLOW_VIEW_TITLES；下方逻辑无需触碰
 */
import { useEffect } from 'react';
import { useLocation, matchPath } from 'react-router-dom';
import { ROUTES, FLOW_VIEWS, type FlowView } from './constants';

// 版本号唯一来源：vite 注入的全局常量（与 ReleasesPage / useVersionCheck 同源）
const APP_VERSION = __APP_VERSION__;

// ==================== 你要改的：路由名称表（一个路由一个名称）====================
const ROUTE_TITLES: Record<string, string> = {
  [ROUTES.FLOW]:                   'Flow',
  [ROUTES.ASSET]:                  'Asset',
  [ROUTES.PIPELINE]:               'Pipeline',
  [ROUTES.DCC]:                    'DCC',
  [ROUTES.ADFLOW]:                 'ADFLOW',
  [ROUTES.ADFLOW_PROJECT]:         '创意生产系统',
  [ROUTES.SETTINGS]:               '设置面板',
  [ROUTES.ACCOUNT]:                '账号设置',
  [ROUTES.SALVAGE]:                'Salvage',
  [ROUTES.SALVAGE_PROJECT]:        'Salvage Project',
  [ROUTES.SALVAGE_ARCHIVE_JOB]:    'Archive Job',
  [ROUTES.SALVAGE_DIRSCAN]:        'Scavenge',
  [ROUTES.SALVAGE_ACTIVITY]:       'Activity',
  '/system/releases':              'Releases',
};

// Flow 子视图各自命名（/flow/:view，含 work-units / financial）
const FLOW_VIEW_TITLES: Record<FlowView, string> = {
  status:       '状态面板',
  timeline:     '时间线面板',
  vendors:      '外包面板',
  'work-units': '任务面板',
  financial:    '资金面板',
  projects:     '项目面板',
  team:         '团队面板',
  debug:        'Debug页面',
};

// ==================== 以下为机制，正常不用动 ====================

// 中文注释：长路径在前，保证具体路由比父路由先命中
const SORTED_KEYS = Object.keys(ROUTE_TITLES).sort((a, b) => b.length - a.length);

function resolveTitle(pathname: string): string {
  // 优先级 1：Flow 子视图 → 取 view 名（含 work-units / financial）
  const flowMatch =
    matchPath('/flow/:view/*', pathname) ?? matchPath('/flow/:view', pathname);
  const view = flowMatch?.params?.view as FlowView | undefined;
  if (view && FLOW_VIEWS.includes(view)) return FLOW_VIEW_TITLES[view];

  // 优先级 2：主表，最具体优先（matchPath 兜底动态段）
  for (const key of SORTED_KEYS) {
    if (matchPath({ path: key, end: false }, pathname)) return ROUTE_TITLES[key];
  }
  return '';
}

/**
 * 全局标签页标题机制：路由变化时自动设置 document.title
 * 格式：「页面名 版本号」，例 'Flow 2026.1.2'；无匹配兜底仅版本号
 */
export function useRouteTitle(): void {
  const { pathname } = useLocation();
  useEffect(() => {
    const page = resolveTitle(pathname);
    document.title = page ? `${page} ${APP_VERSION}` : APP_VERSION;
  }, [pathname]);
}
