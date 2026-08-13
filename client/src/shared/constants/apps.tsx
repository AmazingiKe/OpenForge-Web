/**
 * 职责: Forge 应用切换器的应用清单 + 当前应用识别
 * 场景: TopBar / MainLayout 全局切换栏 共享
 * 可替换性: 新增模块只在此处追加一项；图标走 lucide-react 或外部 svg
 */
import { Ghost, Wrench, Cylinder, Clapperboard, Anchor, Radar, ListChecks, FolderSearch } from 'lucide-react';
import { ROUTES } from '@/routes/constants';

export interface ForgeApp {
  id: string;
  name: string;
  icon: React.ComponentType<{ size?: number; className?: string }> | null;
  iconSrc?: string;
  description: string;
  route?: string;
  url?: string;
  isExternal?: boolean;
  isDivider?: boolean;
}

// ⭐ 应用清单 —— 新增模块在此追加，TopBar/MainLayout 自动消费
const optionalExternalApps: ForgeApp[] = [];

if (import.meta.env.VITE_FORGE_DOCS_URL) {
  optionalExternalApps.push({ id: 'forge-docs', name: 'ForgeDocs', icon: null, iconSrc: '/logo/dcp_logo.svg', description: '团队知识库', url: import.meta.env.VITE_FORGE_DOCS_URL, isExternal: true });
}

if (import.meta.env.VITE_KIDOO_URL) {
  optionalExternalApps.push({ id: 'kidoo', name: 'KidooPipeline', icon: null, iconSrc: '/logo/kidoo_logo.ico', description: 'Kidoo 旧管线系统', url: import.meta.env.VITE_KIDOO_URL, isExternal: true });
}

export const FORGE_APPS: ForgeApp[] = [
  { id: 'flow',     name: 'ForgeFlow',     icon: Ghost,        description: '制作排期系统',     route: ROUTES.FLOW },
  { id: 'asset',    name: 'ForgeAsset',    icon: Cylinder,     description: '资产管理系统',     route: ROUTES.ASSET },
  { id: 'pipeline', name: 'ForgePipeline', icon: Wrench,       description: 'CG流程管线系统',   route: ROUTES.PIPELINE },
  { id: 'adflow',   name: 'ForgeAdFlow',   icon: Clapperboard, description: '广告项目排期',     route: ROUTES.ADFLOW },
  { id: 'salvage',  name: 'ForgeSalvage',  icon: Anchor,       description: '项目打捞',     route: ROUTES.SALVAGE },
  ...(optionalExternalApps.length > 0
    ? [{ id: 'divider1', name: '', icon: null, description: '', isDivider: true }, ...optionalExternalApps]
    : []),
];

// 模块内导航项（机制：NavLink；策略：每个模块自报家门，注册一行即可）
export interface ModuleNavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
  end?: boolean;
}

export const MODULE_NAV_REGISTRY: Record<string, ModuleNavItem[]> = {
  salvage: [
    { to: ROUTES.SALVAGE,          label: '项目', icon: Radar,    end: true },
    { to: ROUTES.SALVAGE_DIRSCAN,  label: '整理', icon: FolderSearch },
    { to: ROUTES.SALVAGE_ACTIVITY, label: '任务', icon: ListChecks },
    // 归档面板已移除（ADR-0016）：归档动作内联到项目面板，归档详情经任务面板进入
    // 设置已并入全局 Settings → Salvage 打捞 → 运行配置，避免模块内重复入口
  ],
  // Flow 走独立 TopBar（携带项目选择 + 视图状态），暂不接管
  // 其他模块 (asset/pipeline/dcc/adflow) 尚无内部 nav；后续在此追加即可
};

// 路由前缀 → 应用 id（无匹配返回 'flow' 兜底）
const ROUTE_PREFIX_TO_APP: Array<{ prefix: string; appId: string }> = [
  { prefix: '/asset',    appId: 'asset' },
  { prefix: '/pipeline', appId: 'pipeline' },
  { prefix: '/adflow',   appId: 'adflow' },
  { prefix: '/salvage',  appId: 'salvage' },
  { prefix: '/dcc',      appId: 'flow' },
  { prefix: '/flow',     appId: 'flow' },
];

export function getCurrentAppId(pathname: string): string {
  for (const entry of ROUTE_PREFIX_TO_APP) {
    if (pathname.startsWith(entry.prefix)) {
      return entry.appId;
    }
  }
  return 'flow';
}

// 这些路由已经在 feature 内部渲染完整 TopBar，无需 MainLayout 顶部重复出现切换栏
const ROUTES_WITH_OWN_TOPBAR = ['/flow', '/settings'];

export function shouldRenderGlobalSwitchBar(pathname: string): boolean {
  for (const prefix of ROUTES_WITH_OWN_TOPBAR) {
    if (pathname.startsWith(prefix)) {
      return false;
    }
  }
  return true;
}
