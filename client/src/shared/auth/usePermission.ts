import { useMemo } from 'react';
import { useAuth } from '@/shared/context/AuthContext';
import { ROLES, type RoleCode, type PermissionCode } from '@/shared/constants/permissions';

/**
 * 权限判定 Hook
 *
 * 职责 (机制): 暴露 hasPermission / hasAnyPermission / hasRole / isSuperAdmin
 *   等查询函数, 给业务 UI 做按钮隐显 / Tab 收敛 / 操作禁用
 * 场景: UserMenu / Settings tab / WRITE 按钮 / 后台管理入口
 * 可替换性 (策略):
 *   - 权限数据源: 走 AuthContext.currentUser.permissions (后端聚合)
 *   - 字符串常量: 走 shared/constants/permissions (唯一住所)
 *   - 业务方不直接读 currentUser.permissions, 避免散点字面量
 *
 * 备注: SUPER_ADMIN 在后端 seed 已挂"*"展开所有权限点, 故无需特判;
 * 这里仍提供 isSuperAdmin 用于"无权限码也想识别管理员"的场景 (如调试入口).
 */
export function usePermission() {
  const { currentUser } = useAuth();

  return useMemo(() => {
    const permSet = new Set(currentUser?.permissions ?? []);
    const roleSet = new Set(currentUser?.roleCodes ?? []);

    return {
      /** 是否拥有指定权限码 */
      hasPermission: (code: PermissionCode): boolean => permSet.has(code),

      /** 是否拥有列表中任一权限码 (OR 语义) */
      hasAnyPermission: (codes: PermissionCode[]): boolean =>
        codes.some((c) => permSet.has(c)),

      /** 是否拥有列表中全部权限码 (AND 语义) */
      hasAllPermissions: (codes: PermissionCode[]): boolean =>
        codes.every((c) => permSet.has(c)),

      /** 是否拥有指定角色 code */
      hasRole: (code: RoleCode): boolean => roleSet.has(code),

      /** 快捷: 是否超管 (用于不挂权限码也想识别管理员的场景, 如 debug 入口) */
      isSuperAdmin: roleSet.has(ROLES.SUPER_ADMIN),

      /** 当前用户全部权限码 (只读视图, 调试用) */
      permissions: Array.from(permSet),

      /** 当前用户全部角色码 (只读视图) */
      roles: Array.from(roleSet),
    };
  }, [currentUser?.permissions, currentUser?.roleCodes]);
}
