/**
 * 路由级权限元数据 (页面 → 权限码)
 *
 * 职责 (机制): 集中维护"哪个顶层路由需要哪个权限"映射, 路由表自动消费
 * 场景: routes/index.tsx 给受保护页面包 <PermissionGate>
 * 可替换性 (策略):
 *   - 加新受保护页面: 在 PAGE_PERMISSIONS 里加一条, 路由表无需手动改 wrap
 *   - 调整某页的权限要求: 改本文件即可, 不动业务页面
 *   - 不在本表内 = 公开 (登录即可访问), 如 /flow /asset /account
 *
 * 设计取舍:
 *   - 颗粒度 = 顶层路由 (页面级), 子区域细粒度由业务页面内部用 <RequirePermission> 控
 *   - codes 默认 OR 语义 (any), 任一满足即放行
 *
 * 后续演进: 若运营需要在后台 GUI 调"页面 ↔ 权限", 可把本表迁到 DB
 * 由后端启动时下发, 这里改成接口拉取后注入 — 接口本身不变.
 */

import { PERMISSIONS, type PermissionCode } from '@/shared/constants/permissions';

/**
 * 页面 key → 所需权限码列表 (any 语义)
 *
 * - ADFLOW: 进入 /adflow 需要 ADFLOW.VIEW (持 EDIT 自然包含, 因 seed 给了 PM/SUPER_ADMIN)
 * - SETTINGS: 进入 /settings/* 需要 SETTINGS.VIEW
 * - SALVAGE: 暂复用 SETTINGS.VIEW (后端 Salvage 鉴权尚未细分, 内网信任先合)
 */
export const PAGE_PERMISSIONS: Record<string, PermissionCode[]> = {
  ADFLOW: [PERMISSIONS.ADFLOW.VIEW],
  SETTINGS: [PERMISSIONS.SETTINGS.VIEW],
  SALVAGE: [PERMISSIONS.SETTINGS.VIEW],
};
