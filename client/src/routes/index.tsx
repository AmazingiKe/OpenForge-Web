import React, { Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import AuthLayout from '../layouts/AuthLayout';
import { FlowProvider } from '../features/flow/FlowProvider';
import { ROUTES } from './constants';
import { PageLoader } from '@/shared/components/Loading';
import { RequireAuth } from '@/shared/auth/RequireAuth';
import { PermissionGate } from '@/shared/auth/PermissionGate';
import { PAGE_PERMISSIONS } from './permissions.config';
import type { PermissionCode } from '@/shared/constants/permissions';

// 懒加载页面组件
const LoginPage = React.lazy(() => import('../features/auth/pages/LoginPage'));
const AdFlowPage = React.lazy(() => import('../features/adflow/pages/AdFlowPage'));
const RegisterPage = React.lazy(() => import('../features/auth/pages/RegisterPage'));
const FlowDashboard = React.lazy(() => import('../features/flow/pages/FlowDashboard'));
const AssetDashboard = React.lazy(() => import('../features/asset/pages/AssetDashboard'));
const PipelineDashboard = React.lazy(() => import('../features/pipeline/pages/PipelineDashboard'));
const DccDashboard = React.lazy(() => import('../features/dcc/pages/DccDashboard'));
const SettingsPage = React.lazy(() => import('../features/settings/pages/SettingsPage'));
const AccountPage = React.lazy(() => import('../features/account/pages/AccountPage'));
const ReleasesPage = React.lazy(() => import('../features/system/pages/ReleasesPage'));

// Salvage 模块页面
const SalvageLayout = React.lazy(() => import('../features/salvage/SalvageLayout'));
const SalvageProjectRadar = React.lazy(() => import('../features/salvage/pages/ProjectRadar'));
const SalvageProjectDetail = React.lazy(() => import('../features/salvage/pages/ProjectDetail'));
const SalvageArchiveJobDetail = React.lazy(() => import('../features/salvage/pages/archive/JobDetail'));
const SalvageDirScanHome = React.lazy(() => import('../features/salvage/pages/scavenge/DirScanHome'));
const SalvageTasksDashboard = React.lazy(() => import('../features/salvage/pages/TasksDashboard'));

// 加载占位组件
const PageLoaderFallback = () => <PageLoader mode="lottie" />;

// 404 页面
const NotFound = () => (
  <div className="flex h-screen items-center justify-center bg-white dark:bg-gray-900">
    <div className="text-center">
      <h1 className="text-6xl font-bold text-gray-300 dark:text-gray-700 mb-4">404</h1>
      <p className="text-gray-600 dark:text-gray-400 mb-6">页面不存在</p>
      <a
        href="/"
        className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
      >
        返回首页
      </a>
    </div>
  </div>
);

// 懒加载包装器
const withSuspense = (Component: React.ComponentType) => (
  <Suspense fallback={<PageLoaderFallback />}>
    <Component />
  </Suspense>
);

// 页面级权限包装: 无权直接渲染 NoPermissionPage, 不重定向, URL 可直观看到"哪个页 + 缺什么权限"
const withPermission = (
  codes: PermissionCode[],
  element: React.ReactNode,
): React.ReactNode => (
  <PermissionGate codes={codes}>{element}</PermissionGate>
);

// Flow 路由共用的 element
const FlowElement = (
  <FlowProvider>
    <Suspense fallback={<PageLoaderFallback />}>
      <FlowDashboard />
    </Suspense>
  </FlowProvider>
);

const SettingsElement = (
  <PermissionGate codes={PAGE_PERMISSIONS.SETTINGS}>
    <FlowProvider>
      <Suspense fallback={<PageLoaderFallback />}>
        <SettingsPage />
      </Suspense>
    </FlowProvider>
  </PermissionGate>
);

// 个人中心: 身份完全来自 AuthContext, 与 Flow 域解耦, 不再注入 FlowProvider
const AccountElement = (
  <Suspense fallback={<PageLoaderFallback />}>
    <AccountPage />
  </Suspense>
);

export const router = createBrowserRouter([
  {
    path: ROUTES.HOME,
    element: <Navigate to={ROUTES.FLOW} replace />,
  },
  // 登录 / 注册页自带完整背景与卡片，bypass AuthLayout 避免双层壳
  {
    path: '/auth/login',
    element: withSuspense(LoginPage),
  },
  {
    path: '/auth/register',
    element: withSuspense(RegisterPage),
  },
  {
    // 整个 MainLayout 子树受 RequireAuth 保护: 未登录直接跳 /auth/login,
    // 受保护页面零挂载. /auth/login 和 /auth/register 在 MainLayout 之外,
    // 不受守卫, 避免死循环.
    element: <RequireAuth><MainLayout /></RequireAuth>,
    children: [
      // Flow 多层级路由 - 同一 element 支持多种 URL 模式
      { path: 'flow', element: FlowElement },
      { path: 'flow/:view', element: FlowElement },
      { path: 'flow/work-units/:category', element: FlowElement },
      { path: 'flow/financial/:tab', element: FlowElement },
      { path: 'flow/p/:projectId', element: FlowElement },
      { path: 'flow/:view/p/:projectId', element: FlowElement },
      { path: 'flow/work-units/:category/p/:projectId', element: FlowElement },
      { path: 'flow/financial/:tab/p/:projectId', element: FlowElement },

      // 其他模块
      {
        path: 'asset',
        element: withSuspense(AssetDashboard),
      },
      {
        path: 'pipeline',
        element: withSuspense(PipelineDashboard),
      },
      {
        path: 'dcc',
        element: withSuspense(DccDashboard),
      },
      {
        path: 'adflow',
        element: withPermission(PAGE_PERMISSIONS.ADFLOW, withSuspense(AdFlowPage)),
      },
      {
        path: 'adflow/project/:uuid',
        element: withPermission(PAGE_PERMISSIONS.ADFLOW, withSuspense(AdFlowPage)),
      },
      // Salvage 模块 - 父路由 SalvageLayout 提供二级 nav + SalvageProviders
      {
        path: 'salvage',
        element: withPermission(PAGE_PERMISSIONS.SALVAGE, withSuspense(SalvageLayout)),
        children: [
          { index: true, element: withSuspense(SalvageProjectRadar) },
          { path: 'projects/:projectId', element: withSuspense(SalvageProjectDetail) },
          { path: 'archive/:jobId', element: withSuspense(SalvageArchiveJobDetail) },
          { path: 'dir-scan', element: withSuspense(SalvageDirScanHome) },
          { path: 'activity', element: withSuspense(SalvageTasksDashboard) },
        ],
      },
      {
        path: 'settings',
        element: SettingsElement,
      },
      {
        path: 'settings/type-management',
        element: SettingsElement,
      },
      {
        path: 'settings/user-types',
        element: SettingsElement,
      },
      {
        path: 'settings/vendor-types',
        element: SettingsElement,
      },
      {
        path: 'settings/task-status',
        element: SettingsElement,
      },
      {
        path: 'settings/project-types',
        element: SettingsElement,
      },
      {
        path: 'settings/departments',
        element: SettingsElement,
      },
      {
        path: 'settings/outsource',
        element: SettingsElement,
      },
      {
        path: 'settings/pipeline',
        element: SettingsElement,
      },
      {
        path: 'settings/work-kinds',
        element: SettingsElement,
      },
      {
        path: 'settings/ai-management',
        element: SettingsElement,
      },
      {
        path: 'settings/ai-providers',
        element: SettingsElement,
      },
      {
        path: 'settings/salvage-config',
        element: SettingsElement,
      },
      {
        path: 'settings/role-permissions',
        element: SettingsElement,
      },

      // 版本历史 (与 Settings 同层级, 任意登录用户可访问)
      {
        path: 'system/releases',
        element: withSuspense(ReleasesPage),
      },

      // 个人中心 - /account 默认跳 /account/home, 各子页同 element 内部派发
      { path: 'account', element: AccountElement },
      { path: 'account/home', element: AccountElement },
      { path: 'account/info', element: AccountElement },
      { path: 'account/security', element: AccountElement },
      { path: 'account/preferences', element: AccountElement },
      { path: 'account/sessions', element: AccountElement },
    ],
  },
  // 404 页面
  {
    path: '*',
    element: <NotFound />,
  },
]);
