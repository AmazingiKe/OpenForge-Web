import React from 'react';
import { usePermission } from './usePermission';
import { NoPermissionPage } from '@/shared/components/NoPermissionPage';
import type { PermissionCode } from '@/shared/constants/permissions';

/**
 * 页面级权限门控
 *
 * 职责 (机制): 包裹整个页面渲染, 缺权限时统一渲染 NoPermissionPage
 *   与 RequirePermission 的区别:
 *     - RequirePermission 用于"控件级隐显" (按钮 / Tab / 入口), 默认 fallback = null
 *     - PermissionGate 用于"页面级访问", 默认 fallback = NoPermissionPage (带引导)
 * 场景: feature 页面最外层 wrap, 例如 VendorPanel / FinancialCenter / SettingsPage
 * 可替换性 (策略):
 *   - 缺失权限码自动传给 NoPermissionPage 展示给用户
 *   - fallback 可覆盖 (例: 用业务自定义占位代替默认无权限页)
 *   - mode=any / all 同 RequirePermission
 *
 * 设计取舍: 路由公开 + 渲染门控, 不挡路由不 redirect; URL 直访仍可 fetch 到页面
 * 详见 docs/adr/0006-page-level-rbac-render-gating.md
 */
export interface PermissionGateProps {
  /** 单个权限码; 与 codes 二选一 */
  code?: PermissionCode;
  /** 多个权限码; 与 code 二选一 */
  codes?: PermissionCode[];
  /** 多权限组合策略: any (默认, 任一满足) / all (全部满足) */
  mode?: 'any' | 'all';
  /** 无权限时的兜底渲染; 不传则用 NoPermissionPage */
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export const PermissionGate: React.FC<PermissionGateProps> = ({
  code,
  codes,
  mode = 'any',
  fallback,
  children,
}) => {
  const { hasPermission, hasAnyPermission, hasAllPermissions } = usePermission();

  let granted = false;
  let displayCode: string | undefined;

  if (code) {
    granted = hasPermission(code);
    displayCode = code;
  } else if (codes && codes.length > 0) {
    granted = mode === 'all' ? hasAllPermissions(codes) : hasAnyPermission(codes);
    displayCode = codes.join(mode === 'all' ? ' AND ' : ' OR ');
  } else {
    // 两个都没传 = 配置错误, 视为公开 (避免锁死页面)
    granted = true;
  }

  if (granted) {
    return <>{children}</>;
  }

  if (fallback !== undefined) {
    return <>{fallback}</>;
  }
  return <NoPermissionPage requiredCode={displayCode} />;
};

export default PermissionGate;
