// Forge API Client - Account (当前登录用户视角)
//
// 职责: 当前用户专属接口 (信息 / 头像 / 偏好 / 安全等)
// 场景: 个人中心 / 顶栏头像 / AuthContext 启动期登录态判定
// 可替换性: API 路径变更只动本文件; mapper 隔离后端 snake_case

import { BASE_API, fetchJson } from './_http';

// ============================================================
// 当前登录账号 (从 /auth/me 迁来, 与 avatar / preferences 等同属 account 状态域)
// ============================================================

export interface CurrentAccount {
  userId: string;
  name: string;
  nickname?: string | null;
  email?: string | null;
  phone?: string | null;
  avatar?: string | null;
  departmentId?: string | null;
  levelId?: string | null;
  isActive: boolean;
  isPendingApproval: boolean;
  roleCodes: string[];
  permissions: string[];
  // 权限码 → scope ('ALL'/'OWN'); v4 增量字段, permissions 保持扁平不变
  permissionScopes: Record<string, string>;
}

interface RawCurrentAccount {
  user_id: string;
  name: string;
  nickname: string | null;
  email: string | null;
  phone: string | null;
  avatar: string | null;
  department_id: string | null;
  level_id: string | null;
  is_active: boolean;
  is_pending_approval: boolean;
  role_codes: string[];
  permissions: string[];
  permission_scopes?: Record<string, string>;
}

function mapCurrentAccount(r: RawCurrentAccount): CurrentAccount {
  return {
    userId: r.user_id,
    name: r.name,
    nickname: r.nickname,
    email: r.email,
    phone: r.phone,
    avatar: r.avatar,
    departmentId: r.department_id,
    levelId: r.level_id,
    isActive: r.is_active,
    isPendingApproval: r.is_pending_approval,
    roleCodes: r.role_codes,
    permissions: r.permissions,
    permissionScopes: r.permission_scopes ?? {},
  };
}

/**
 * 拉取当前登录账号信息 + 扁平权限码列表
 * 401 = 未登录, 调用方需 catch
 */
export async function getCurrentAccount(): Promise<CurrentAccount> {
  const r = await fetchJson<RawCurrentAccount>(`${BASE_API}/account/info`);
  return mapCurrentAccount(r);
}

// ============================================================
// 头像
// ============================================================

export interface UploadedAvatar {
  avatar: string;   // 后端落盘 key, 例: "avatars/u_xxx/1716364800_a3f9c1d8.webp"
  url: string;      // 可直接给 <img src> 的相对 URL, 例: "/uploads/..."
  size: number;     // 处理后字节数 (webp)
}

/**
 * 上传当前用户头像
 * - 服务端会做 MIME 嗅探 / Pillow resize / webp 转换 / 原子写盘
 * - 单文件最大 5MB (后端 AVATAR_MAX_BYTES 配置)
 */
export async function uploadMyAvatar(file: File): Promise<UploadedAvatar> {
  const form = new FormData();
  form.append('file', file);
  const resp = await fetch(`${BASE_API}/account/avatar`, {
    method: 'POST',
    credentials: 'same-origin',
    body: form,
    // 不设 Content-Type, 让浏览器自动加 boundary
  });
  if (!resp.ok) {
    const text = await resp.text();
    const err: any = new Error(`上传失败: ${resp.status} ${resp.statusText}`);
    err.status = resp.status;
    err.body = text;
    throw err;
  }
  const data = await resp.json();
  return {
    avatar: data.avatar,
    url: data.url,
    size: data.size,
  };
}

/**
 * 删除当前用户头像 (恢复默认)
 */
export async function deleteMyAvatar(): Promise<void> {
  const resp = await fetch(`${BASE_API}/account/avatar`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!resp.ok) {
    const text = await resp.text();
    const err: any = new Error(`删除失败: ${resp.status} ${resp.statusText}`);
    err.status = resp.status;
    err.body = text;
    throw err;
  }
}

// ============================================================
// 用户个人偏好 (user_preferences 表, key-value 机制)
// Key 注册表: docs/backend/organization/user-preference-keys.md
// ============================================================

export interface PreferenceItem {
  key: string;
  value: unknown;
}

export async function getPreference(key: string): Promise<PreferenceItem | null> {
  try {
    return await fetchJson<PreferenceItem>(`${BASE_API}/account/preferences/${key}`);
  } catch (err: any) {
    if (err?.status === 404) return null;
    throw err;
  }
}

export async function upsertPreference(key: string, value: unknown): Promise<PreferenceItem> {
  return fetchJson<PreferenceItem>(`${BASE_API}/account/preferences/${key}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value }),
  });
}

// ============================================================
// 登录设备 / 会话 (user_sessions 表)
// 时间字段为后端 naive UTC, 消费方按 UTC 解析 (见 LoginSessions)
// ============================================================

export interface SessionItem {
  sessionId: string;
  clientKind: string;          // WEB / DCC
  userAgent: string | null;    // 原始 UA, 由 parseUserAgent 解析展示
  ipAddress: string | null;
  issuedAt: string | null;     // 首次登录时间 (ISO, 无时区后缀)
  lastSeenAt: string | null;   // 最后活跃时间 (ISO, 无时区后缀)
  isCurrent: boolean;          // 是否当前所用会话 (列表内不可吊销)
}

interface RawSessionItem {
  session_id: string;
  client_kind: string;
  user_agent: string | null;
  ip_address: string | null;
  issued_at: string | null;
  last_seen_at: string | null;
  is_current: boolean;
}

function mapSession(r: RawSessionItem): SessionItem {
  return {
    sessionId: r.session_id,
    clientKind: r.client_kind,
    userAgent: r.user_agent,
    ipAddress: r.ip_address,
    issuedAt: r.issued_at,
    lastSeenAt: r.last_seen_at,
    isCurrent: r.is_current,
  };
}

/**
 * 拉取当前用户所有活跃会话 (按最后活跃倒序)
 */
export async function listMySessions(): Promise<SessionItem[]> {
  const rows = await fetchJson<RawSessionItem[]>(`${BASE_API}/account/sessions`);
  return rows.map(mapSession);
}

/**
 * 远程退出指定设备 (仅限本人非当前会话; 后端 204)
 */
export async function revokeMySession(sessionId: string): Promise<void> {
  const resp = await fetch(`${BASE_API}/account/sessions/${sessionId}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!resp.ok) {
    const text = await resp.text();
    const err: any = new Error(`退出设备失败: ${resp.status} ${resp.statusText}`);
    err.status = resp.status;
    err.body = text;
    throw err;
  }
}
