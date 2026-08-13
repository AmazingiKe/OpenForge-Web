import React from 'react';
import { usePermission } from './usePermission';
import type { PermissionCode } from '@/shared/constants/permissions';

/**
 * 权限隐显包装 (与 RequireAuth 解耦, 后者管"是否登录", 本组件管"是否够权限")
 *
 * 职责 (机制): 当前用户不具备权限时, 直接不渲染 children (默认), 或渲染 fallback
 * 场景:
 *   - 系统设置 Tab / 调试入口 / 用户审批入口等敏感菜单项
 *   - 写操作按钮 (新建项目 / 删除任务) 按权限隐藏
 * 可替换性 (策略):
 *   - mode="any" 拥有任一权限即可见; mode="all" 必须全部满足
 *   - fallback 不传 = 直接 null, 传了用 fallback (如 disable + tooltip)
 *
 * 设计取舍: 不显示 disable 灰色按钮, 直接隐藏 — 给"看得到点不到"的 UI 反而
 * 困惑用户. 如业务真需要 disable 态, 调用方自己用 usePermission() 判断后
 * 渲染 disabled props.
 */
export interface RequirePermissionProps {
  /** 单个权限码; 与 codes 二选一 */
  code?: PermissionCode;
  /** 多个权限码; 与 code 二选一 */
  codes?: PermissionCode[];
  /** 多权限组合策略: any (默认, 任一满足) / all (全部满足) */
  mode?: 'any' | 'all';
  /** 无权限时的兜底渲染, 不传则 null */
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export const RequirePermission: React.FC<RequirePermissionProps> = ({
  code,
  codes,
  mode = 'any',
  fallback = null,
  children,
}) => {
  const { hasPermission, hasAnyPermission, hasAllPermissions } = usePermission();

  let granted = false;
  if (code) {
    granted = hasPermission(code);
  } else if (codes && codes.length > 0) {
    granted = mode === 'all' ? hasAllPermissions(codes) : hasAnyPermission(codes);
  } else {
    // 两个都没传 = 配置错误, 默认拒绝
    granted = false;
  }

  if (!granted) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
};

export default RequirePermission;
