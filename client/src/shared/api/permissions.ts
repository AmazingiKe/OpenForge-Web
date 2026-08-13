/**
 * 权限点 / 角色权限绑定 API 客户端
 *
 * 职责: 调用 /api/v1/system/permissions/* 与 /api/v1/system/roles/*
 * 场景: 设置页 "角色权限管理" 矩阵 UI (RolePermissionManager)
 * 可替换性: snake → camel 转换集中于此, 业务页面只用 camel
 */

import { fetchJson, BASE_API } from './_http';

import type { PermissionScope } from '@/shared/constants/permissions';

export interface PermissionItem {
  id: string;
  code: string;
  name: string;
  module: string;
  action: string;
  note: string | null;
  isSystem: boolean;
  // 该权限点 EDIT 是否支持 OWN 行级档 (矩阵 UI 据此渲染三态/两态)
  supportsOwnScope: boolean;
}

export interface RolePermissionEntry {
  permissionId: string;
  scope: PermissionScope;
}

export interface RoleAuthorityItem {
  id: string;
  code: string;
  name: string;
  note: string | null;
  isSystem: boolean;
  isActive: boolean;
  sort: number;
}

function mapPermFromApi(d: any): PermissionItem {
  return {
    id: d.id,
    code: d.code,
    name: d.name,
    module: d.module,
    action: d.action,
    note: d.note ?? null,
    isSystem: !!d.is_system,
    supportsOwnScope: !!d.supports_own_scope,
  };
}

function mapRoleFromApi(d: any): RoleAuthorityItem {
  return {
    id: d.id,
    code: d.code,
    name: d.name,
    note: d.note ?? null,
    isSystem: !!d.is_system,
    isActive: d.is_active !== false,
    sort: d.sort ?? 0,
  };
}

export async function listPermissions(): Promise<PermissionItem[]> {
  const data = await fetchJson<any[]>(`${BASE_API}/system/permissions`);
  return data.map(mapPermFromApi);
}

export async function listRoles(): Promise<RoleAuthorityItem[]> {
  const data = await fetchJson<any[]>(`${BASE_API}/system/roles`);
  return data.map(mapRoleFromApi);
}

export async function getRolePermissionEntries(roleId: string): Promise<RolePermissionEntry[]> {
  const data = await fetchJson<any[]>(`${BASE_API}/system/permissions/roles/${roleId}`);
  return data.map((d) => ({
    permissionId: d.permission_id,
    scope: d.scope,
  }));
}

export async function setRolePermissions(
  roleId: string,
  entries: RolePermissionEntry[],
): Promise<void> {
  await fetchJson<any[]>(`${BASE_API}/system/permissions/roles/${roleId}`, {
    method: 'PUT',
    body: JSON.stringify({
      items: entries.map((e) => ({ permission_id: e.permissionId, scope: e.scope })),
    }),
  });
}
