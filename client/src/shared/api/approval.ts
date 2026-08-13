/**
 * 用户审批 API 客户端
 *
 * 职责: 调 /api/v1/auth/pending-users + /auth/approve + /auth/reject
 * 场景: 团队页"审批" tab (TeamList 组件)
 * 可替换性: snake → camel 转换集中于此; 业务页面只用 camel
 */

import { fetchJson, BASE_API } from './_http';

export interface PendingUser {
  userId: string;
  name: string;
  nickname: string | null;
  email: string | null;
  createdAt: string | null;
}

export interface ApproveUserPayload {
  departmentId: string;
  levelId: string;
  /** 可选, 不传则保留注册时的默认 ARTIST 角色 */
  roleId?: string;
}

function mapPendingFromApi(d: any): PendingUser {
  return {
    userId: d.user_id,
    name: d.name,
    nickname: d.nickname ?? null,
    email: d.email ?? null,
    createdAt: d.created_at ?? null,
  };
}

export async function listPendingUsers(): Promise<PendingUser[]> {
  const data = await fetchJson<any[]>(`${BASE_API}/auth/pending-users`);
  return data.map(mapPendingFromApi);
}

export async function approveUser(userId: string, payload: ApproveUserPayload): Promise<void> {
  await fetchJson<{ ok: boolean }>(`${BASE_API}/auth/approve/${userId}`, {
    method: 'POST',
    body: JSON.stringify({
      department_id: payload.departmentId,
      level_id: payload.levelId,
      role_id: payload.roleId,
    }),
  });
}

export async function rejectUser(userId: string): Promise<void> {
  await fetchJson<{ ok: boolean }>(`${BASE_API}/auth/reject/${userId}`, {
    method: 'POST',
  });
}
