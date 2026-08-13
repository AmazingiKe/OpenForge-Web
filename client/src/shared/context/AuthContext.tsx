import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { logout as apiLogout } from '@/shared/api/auth';
import { getCurrentAccount, CurrentAccount } from '@/shared/api/account';
import { UNAUTHORIZED_EVENT } from '@/shared/api/_http';
import { BackendReconnecting } from '@/shared/components/Loading';

/**
 * 全局登录态 Context
 *
 * 职责: 启动期拉 /account/info 拿当前账号; 暴露 currentUser / loading / backendDown / refresh / logout
 * 场景: GlobalSwitchBar / UserMenu / 个人中心 / RequireAuth / 任何需要判断登录态的组件
 * 可替换性: 若后续上 store 库 (Zustand / Redux), 改本文件不动消费方
 *
 * 后端约定 (见 api/v1/account/info.py):
 *   - 已登录: 200 + 完整账号信息
 *   - 未登录 / 过期: 401, body 透传后端 detail
 *   - 后端宕机 / 重启: 5xx 或网络错误 (非 401) —— 登录态未知, 不可误判为未登录
 */

// 后端不可用时的重连轮询间隔 (ms): 太短压垮刚启动的后端, 太长用户等得久, 3s 折中
const RECONNECT_INTERVAL_MS = 3000;

interface AuthContextValue {
  currentUser: CurrentAccount | null;
  loading: boolean;
  // 后端不可用 (5xx / 网络错误): true 时登录态未知, 消费方不应据此判定"未登录"
  backendDown: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  currentUser: null,
  loading: true,
  backendDown: false,
  refresh: async () => { /* placeholder */ },
  logout: async () => { /* placeholder */ },
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<CurrentAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [backendDown, setBackendDown] = useState(false);
  // 跳转锁: 8 个并发请求同时返回 401 时, 只触发一次跳登录
  // 不需要 reset, 全页 location.href 重载后整个 AuthProvider 重新 mount
  const handlingUnauthorizedRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const u = await getCurrentAccount();
      // 探测成功 = 后端在线 + 已登录: 清断连标记, 落账号
      setBackendDown(false);
      setCurrentUser(u);
    } catch (e: any) {
      if (e?.status === 401) {
        // 401 = 真未登录: 后端在线, 清断连标记, 置空账号 (交由守卫跳登录)
        setBackendDown(false);
        setCurrentUser(null);
      } else {
        // 非 401 (5xx / 网络错误) = 后端不可用: 登录态未知, 标记断连,
        // 保留 currentUser 原值, 不误判为未登录 (避免把已登录用户踢去登录页)
        console.error('[AuthContext] 后端不可用, 进入重连:', e);
        setBackendDown(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } catch (e) {
      // 即使后端调用失败, 前端也强制清状态 + 跳登录, 不留半态
      console.warn('[AuthContext] logout 后端调用失败, 强制前端清状态:', e);
    }
    setCurrentUser(null);
    window.location.href = '/auth/login';
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // 后端不可用时启动重连: 轮询 + 窗口聚焦 / 网络恢复立即重探
  // 后端恢复后 refresh 成功 → setBackendDown(false) → 本 effect 自然停轮询
  useEffect(() => {
    if (!backendDown) return;
    const probe = () => { void refresh(); };
    const timer = window.setInterval(probe, RECONNECT_INTERVAL_MS);
    window.addEventListener('focus', probe);
    window.addEventListener('online', probe);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', probe);
      window.removeEventListener('online', probe);
    };
  }, [backendDown, refresh]);

  // 监听全局 401 事件: 任意业务 API 返回 401 → 清状态 + 跳登录
  // 用 window.location.href 全页跳转, 顺带把所有 in-flight 请求 / 模块级
  // 缓存 (如 FlowProvider 的 flowDataCache) 一并清空, 避免半态污染
  useEffect(() => {
    const handler = () => {
      if (handlingUnauthorizedRef.current) return;
      handlingUnauthorizedRef.current = true;
      setCurrentUser(null);
      if (!window.location.pathname.startsWith('/auth/login')) {
        window.location.href = '/auth/login';
      }
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handler);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handler);
  }, []);

  return (
    <AuthContext.Provider value={{ currentUser, loading, backendDown, refresh, logout }}>
      {children}
      {/* 后端不可用: 全局遮罩 (覆盖登录页 + 业务页), 恢复自动卸载 */}
      {backendDown && <BackendReconnecting />}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
