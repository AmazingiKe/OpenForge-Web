/**
 * 页面/导航 ↔ VIEW 权限码 映射 (前端单一住所)
 *
 * 职责: 集中维护"哪个页面/导航入口需要哪个 VIEW 权限码"
 * 场景:
 *   - TopBar nav 入口可见性 (本仓库目前选择"不藏入口", 此映射保留供未来切换)
 *   - PermissionGate 包页面时的权限码声明
 * 可替换性: 增删页面只动本文件 + 对应页面 wrap; 后端 require_permission 与之镜像
 *
 * 设计取舍:
 *   - 值为空数组 = 公开页面 (登录即可访问)
 *   - 单页对应单码 (新模型已不再用 OR 多码绕开行级语义)
 *   - nav id 与 TopBar.tsx 的 navItems[i].id 严格对齐, 字符串不可拼写漂移
 */

import { PERMISSIONS } from './permissions';

/** TopBar 七大 nav 入口 ↔ VIEW 权限码 */
export const NAV_PERMISSION_MAP: Record<string, string[]> = {
  status: [PERMISSIONS.FLOW.STATUS.VIEW],
  timeline: [PERMISSIONS.FLOW.TIMELINE.VIEW],
  vendors: [PERMISSIONS.FLOW.VENDORS.VIEW],
  'work-units': [PERMISSIONS.FLOW.WORK_UNITS.VIEW],
  financial: [PERMISSIONS.FLOW.FINANCIAL.VIEW],
  projects: [PERMISSIONS.FLOW.PROJECTS.VIEW],
  team: [PERMISSIONS.FLOW.TEAM.VIEW],
};

/** 顶层 App 页面 ↔ VIEW 权限码
 *  注: ASSET / DCC 已从权限模型移除 (B2 硬删), 登录即可访问;
 *      ADFLOW 是项目经理工具, 走独立权限码
 */
export const APP_PAGE_PERMISSION_MAP: Record<string, string[]> = {
  adflow: [PERMISSIONS.ADFLOW.VIEW],
};

/** Settings 页 ↔ VIEW 权限码 (新模型: 整个设置页共用一对 VIEW/EDIT, 不再按 tab 拆) */
export const SETTINGS_PAGE_PERMISSION: string[] = [PERMISSIONS.SETTINGS.VIEW];
