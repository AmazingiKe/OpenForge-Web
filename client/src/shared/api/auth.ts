// 认证 v2 API 客户端
// 详见 docs/backend/auth/specs/认证授权重设计_v2.md §6
//
// 职责：封装 /api/v1/auth/* 路由的请求与响应解析
// 场景：登录页 / 注册页 / AuthProvider 引用
// 可替换性：URL 改动只需修改本文件；fetchJson 已统一带 Cookie

import { BASE_API, fetchJson } from './_http';

const AUTH_BASE = `${BASE_API}/auth`;

// 当前登录账号 (CurrentAccount / getCurrentAccount) 已迁至 shared/api/account.ts
// /auth 留动作: login / logout / register / change-password

// ============================================================
// 后端业务错误码（HTTPException.detail 透传）
// ============================================================

export interface AuthErrorBody {
  code: string;
  message: string;
}

export function parseAuthError(err: unknown): AuthErrorBody | null {
  // 上游 fetchJson 抛出的 err.body 是字符串；尝试 JSON 解析提取 detail
  const anyErr = err as { body?: string };
  if (!anyErr?.body) return null;
  try {
    const parsed = JSON.parse(anyErr.body);
    const detail = parsed.detail;
    if (detail && typeof detail === 'object' && 'code' in detail) {
      return detail as AuthErrorBody;
    }
    return null;
  } catch {
    return null;
  }
}

// ============================================================
// API 调用
// ============================================================

export interface LoginPayload {
  email: string;
  password: string;
}

// 登录响应有两种分支:
//  1. 成功 → { needsInitialPassword: false, userId, expiresIn }  (后端已 Set-Cookie)
//  2. 首次设密 → { needsInitialPassword: true, userId, setupToken, expiresIn }
// 调用方按 needsInitialPassword 字段判定走哪条 UI 分支
export type LoginResult =
  | { needsInitialPassword: false; userId: string; expiresIn: number }
  | { needsInitialPassword: true; userId: string; setupToken: string; expiresIn: number };

interface RawLoginOk { user_id: string; expires_in: number }
interface RawNeedsInitial {
  code: 'NEEDS_INITIAL_PASSWORD';
  user_id: string;
  setup_token: string;
  expires_in: number;
}

export async function login(payload: LoginPayload): Promise<LoginResult> {
  const r = await fetchJson<RawLoginOk | RawNeedsInitial>(
    `${AUTH_BASE}/login`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
  if ('code' in r && r.code === 'NEEDS_INITIAL_PASSWORD') {
    return {
      needsInitialPassword: true,
      userId: r.user_id,
      setupToken: r.setup_token,
      expiresIn: r.expires_in,
    };
  }
  const ok = r as RawLoginOk;
  return {
    needsInitialPassword: false,
    userId: ok.user_id,
    expiresIn: ok.expires_in,
  };
}

export interface SetupPasswordPayload {
  setup_token: string;
  new_password: string;
}

export async function setupPassword(
  payload: SetupPasswordPayload,
): Promise<{ userId: string; expiresIn: number }> {
  const r = await fetchJson<{ user_id: string; expires_in: number }>(
    `${AUTH_BASE}/setup-password`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
  return { userId: r.user_id, expiresIn: r.expires_in };
}

export async function logout(): Promise<void> {
  await fetchJson(`${AUTH_BASE}/logout`, { method: 'POST' });
}

export interface RegisterPayload {
  real_name: string;
  nickname?: string | null;
  email: string;
  password: string;
}

export async function register(payload: RegisterPayload): Promise<{ userId: string; message: string }> {
  const r = await fetchJson<{ user_id: string; message: string }>(
    `${AUTH_BASE}/register`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
  return { userId: r.user_id, message: r.message };
}

export interface ChangePasswordPayload {
  old_password: string;
  new_password: string;
}

export async function changePassword(payload: ChangePasswordPayload): Promise<void> {
  await fetchJson(`${AUTH_BASE}/change-password`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
