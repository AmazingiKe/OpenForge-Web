import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/shared/context/AuthContext';
import { PageLoader } from '@/shared/components/Loading/PageLoader';

/**
 * 路由守卫: 未登录直接拦在登录页, 受保护页面根本不挂载
 *
 * 职责 (机制):
 *   - loading 期间渲染 PageLoader, 避免 AuthContext 异步就绪前误判为"未登录"
 *   - currentUser 为空时跳 /auth/login (replace, 不污染历史)
 *   - 已登录直接放行 children
 *
 * 场景: 包在 MainLayout 外层, 保护所有受限路由 (/flow /settings /account 等)
 *
 * 可替换性 (策略):
 *   - 守卫只判断"有没有 currentUser", 不判断 token 是否过期 —— 后者前端
 *     在不问后端的前提下做不到, 由响应拦截器统一兜底 (见 _http.ts + AuthContext)
 *   - 跳转目标走 ROUTES 常量层即可换站点入口
 *   - 后端不可用 (backendDown) 时不做跳转决策: "服务挂了" ≠ "未登录",
 *     停在原地等 AuthContext 重连 (遮罩由 AuthProvider 层提供)
 *
 * 备注: HttpOnly Cookie 在 JS 读不到也写不到, 所以本守卫不像传统 Bearer
 * 项目那样"看 localStorage 有没有 token", 而是看登录态 (currentUser).
 * 登录成功统一跳 /flow, 不做 from 回跳 (避免冗余状态传递).
 */
export const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, loading, backendDown } = useAuth();

  if (loading) {
    return <PageLoader mode="lottie" />;
  }

  // 后端不可用且尚未确认登录态: 不误跳登录页, 渲染占位等重连
  // (重连遮罩在 AuthProvider 层全局叠加, 后端恢复后自动重判)
  if (!currentUser && backendDown) {
    return <PageLoader mode="lottie" />;
  }

  if (!currentUser) {
    return <Navigate to="/auth/login" replace />;
  }

  return <>{children}</>;
};

export default RequireAuth;
