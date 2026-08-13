import { v4 as uuidv4 } from 'uuid';

export const API_ROOT = '/api';
export const API_VERSION = '/v1';
export const BASE_API = `${API_ROOT}${API_VERSION}`;

export const WECOM_SERVICE_API = '/wecom-service-api';

export function generateUUID(): string {
  return uuidv4();
}

// 全局未登录事件名: 401 时统一触发, AuthContext 监听后清状态 + 跳登录
// 通过事件总线解耦, 让 _http.ts 不依赖 React Router
export const UNAUTHORIZED_EVENT = 'forge:unauthorized';

// 登录态接口本身的 401 不该触发跳转, 避免死循环 / 干扰登录页错误提示
const AUTH_PUBLIC_PATHS = ['/auth/login', '/auth/register', '/auth/setup-password'];

export async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    // 默认携带同域 Cookie，认证 v2 走 sessionId Cookie
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
    ...options,
  });
  if (!response.ok) {
    // 401 = session 失效, 统一兜底: 触发全局事件, AuthContext 接管跳登录
    // 不在这里 navigate / window.location, 保持本模块零路由耦合
    if (response.status === 401 && !AUTH_PUBLIC_PATHS.some(p => url.includes(p))) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    const errorText = await response.text();
    console.error('🚨 [API Error] Response:', {
      status: response.status,
      statusText: response.statusText,
      body: errorText
    });
    const err: any = new Error(`API Error: ${response.status} ${response.statusText}`);
    err.status = response.status;
    err.body = errorText;
    throw err;
  }
  return response.json();
}
