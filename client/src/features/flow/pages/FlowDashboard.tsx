import React, { useEffect, useMemo, lazy, Suspense } from 'react';
import { useNavigate, useParams, useLocation, useSearchParams } from 'react-router-dom';
import { useFlow, type FlowViewId } from '../FlowProvider';
import { TopBar } from '@/shared/components/TopBar';
import { START_OF_WEEK } from '@/shared/constants';
import { PageLoader, LoadingSpinner } from '@/shared/components/Loading';
import { PermissionGate } from '@/shared/auth/PermissionGate';
import { NAV_PERMISSION_MAP } from '@/shared/constants/nav';
import { resolveInitialProjectId, writeLastProjectId } from '../lastProjectStorage';

// 懒加载视图组件
const Timeline = lazy(() => import('../components/Timeline').then(m => ({ default: m.Timeline })));
const Dashboard = lazy(() => import('../components/Dashboard').then(m => ({ default: m.Dashboard })));
const StatusPanel = lazy(() => import('../components/statusPanel').then(m => ({ default: m.StatusPanel })));
const FinancialCenter = lazy(() => import('../components/FinancialCenter').then(m => ({ default: m.FinancialCenter })));
const VendorPanel = lazy(() => import('../components/vendorPanel').then(m => ({ default: m.VendorPanel })));
const ProjectList = lazy(() => import('../components/ProjectList').then(m => ({ default: m.ProjectList })));
const WorkUnitList = lazy(() => import('../components/WorkUnitList').then(m => ({ default: m.WorkUnitList })));
const TeamList = lazy(() => import('../components/TeamList').then(m => ({ default: m.TeamList })));
const DebugPanel = lazy(() => import('../components/debug/DebugPanel').then(m => ({ default: m.DebugPanel })));
import {
  ROUTES,
  type FlowView,
  type WorkUnitCategory,
  type FinancialTab,
  DEFAULT_FLOW_VIEW,
  DEFAULT_WORK_UNIT_CATEGORY,
  DEFAULT_FINANCIAL_TAB,
  isValidFlowView,
  isValidWorkUnitCategory,
  isValidFinancialTab,
  isValidUUID,
  flowViewPath,
  flowWorkUnitsCategoryPath,
  flowFinancialTabPath,
  viewSupportsProjectContext,
} from '@/routes/constants';

/**
 * 按视图拼接带项目上下文的 Flow 路径（work-units 带 category，financial 带 tab）
 * 职责：项目选择导航与冷启动回落共用同一套路径规则
 */
function buildFlowPath(
  view: FlowView,
  category: WorkUnitCategory,
  financialTab: FinancialTab,
  projectId?: string,
): string {
  if (view === 'work-units') {
    return flowWorkUnitsCategoryPath(category, projectId);
  }
  if (view === 'financial') {
    return flowFinancialTabPath(financialTab, projectId);
  }
  return flowViewPath(view, projectId);
}

/**
 * 从 URL 解析 Flow 路由参数
 */
function useFlowRouteParams() {
  const params = useParams<{
    view?: string;
    category?: string;
    tab?: string;
    projectId?: string;
  }>();
  const location = useLocation();

  return useMemo(() => {
    const pathname = location.pathname;

    // 解析 view：优先从 params 获取，否则根据路径判断
    let view: FlowView = DEFAULT_FLOW_VIEW;
    if (params.view) {
      view = isValidFlowView(params.view) ? params.view : DEFAULT_FLOW_VIEW;
    } else if (pathname.includes('/work-units')) {
      view = 'work-units';
    } else if (pathname.includes('/financial')) {
      view = 'financial';
    }

    // 解析 category：仅当 view 为 work-units 时有效
    let category: WorkUnitCategory = DEFAULT_WORK_UNIT_CATEGORY;
    if (params.category && isValidWorkUnitCategory(params.category)) {
      category = params.category;
    }

    // 解析 tab：仅当 view 为 financial 时有效
    let financialTab: FinancialTab = DEFAULT_FINANCIAL_TAB;
    if (params.tab && isValidFinancialTab(params.tab)) {
      financialTab = params.tab;
    }

    // 解析 projectId：须为合法 UUID
    let projectId: string | null = null;
    if (params.projectId && isValidUUID(params.projectId)) {
      projectId = params.projectId;
    }

    // 判断是否需要重定向
    let needsRedirect = false;
    let redirectTo: string | null = null;

    // 仅 /flow 时重定向到 /flow/status
    if (pathname === '/flow' || pathname === '/flow/') {
      needsRedirect = true;
      redirectTo = flowViewPath(DEFAULT_FLOW_VIEW);
    }

    // /flow/work-units 无 category 时重定向
    if (pathname === '/flow/work-units' || pathname === '/flow/work-units/') {
      needsRedirect = true;
      redirectTo = flowWorkUnitsCategoryPath(
        DEFAULT_WORK_UNIT_CATEGORY,
        projectId ?? undefined
      );
    }

    // /flow/financial 无 tab 时重定向
    if (pathname === '/flow/financial' || pathname === '/flow/financial/') {
      needsRedirect = true;
      redirectTo = flowFinancialTabPath(
        DEFAULT_FINANCIAL_TAB,
        projectId ?? undefined
      );
    }

    // 非法 view 重定向
    if (params.view && !isValidFlowView(params.view) && !pathname.includes('/work-units') && !pathname.includes('/financial')) {
      needsRedirect = true;
      redirectTo = flowViewPath(DEFAULT_FLOW_VIEW);
    }

    // 不支持项目上下文的视图（status/projects/team）带了 projectId，需要重定向去掉
    if (projectId && !viewSupportsProjectContext(view)) {
      needsRedirect = true;
      redirectTo = flowViewPath(view);
      projectId = null;
    }

    return { view, category, financialTab, projectId, needsRedirect, redirectTo };
  }, [params, location.pathname]);
}

export default function FlowDashboard() {
  const navigate = useNavigate();
  const flow = useFlow();
  // URL ?q=：任务面板的跳转定位搜索词（如财务中心按镜头 code 跳入）
  const [searchParams] = useSearchParams();
  const taskSearchQuery = searchParams.get('q') ?? undefined;
  const { view, category, financialTab, projectId, needsRedirect, redirectTo } =
    useFlowRouteParams();

  // 重定向逻辑
  useEffect(() => {
    if (needsRedirect && redirectTo) {
      navigate(redirectTo, { replace: true });
    }
  }, [needsRedirect, redirectTo, navigate]);

  // URL -> FlowProvider 状态同步
  useEffect(() => {
    if (view !== flow.currentView) {
      flow.setCurrentView(view as FlowViewId);
    }
  }, [view, flow]);

  // 从 URL 同步 projectId
  useEffect(() => {
    const urlProjectId = projectId ?? null;
    if (urlProjectId !== flow.soloProjectId) {
      flow.setSoloProjectId(urlProjectId);
    }
  }, [projectId, flow]);

  // 冷启动回落：URL 无 projectId 时恢复上次/最新活跃项目
  // 删除全局「所有项目」后，当前项目恒为具体值，不再有 URL 无项目的常驻态
  useEffect(() => {
    if (flow.isLoading) return;
    if (projectId) return;
    if (flow.projects.length === 0) return;
    const resolved = resolveInitialProjectId(flow.projects);
    if (!resolved) return;
    navigate(buildFlowPath(view, category, financialTab, resolved), { replace: true });
  }, [flow.isLoading, flow.projects, projectId, view, category, financialTab, navigate]);

  // 视图切换：通过 URL 导航，始终保持 projectId
  const handleChangeView = (newView: string) => {
    if (newView === 'settings') {
      navigate(ROUTES.SETTINGS);
      return;
    }
    if (isValidFlowView(newView)) {
      navigate(flowViewPath(newView, projectId ?? undefined));
    }
  };

  const handleOpenSettings = (tab: string) => {
    flow.setSettingsTab(tab);
    navigate(ROUTES.SETTINGS);
  };

  // 项目选择：写设备本地持久化 + 通过 URL 导航（id 恒为具体项目）
  const handleSelectProject = (id: string) => {
    writeLastProjectId(id);
    navigate(buildFlowPath(view, category, financialTab, id));
  };

  // 项目跳转：从项目面板跳转到时间面板
  const handleJumpToProject = (projectId: string) => {
    navigate(flowViewPath('timeline', projectId));
  };

  // 任务面板跳转：从项目面板跳转到制作任务
  const handleJumpToWorkUnits = (projectId: string) => {
    navigate(flowWorkUnitsCategoryPath('production', projectId));
  };

  // 资金面板跳转：从项目面板跳转到项目资金分析
  const handleJumpToFinancial = (projectId: string) => {
    navigate(flowFinancialTabPath('project', projectId));
  };

  // 资金面板跳转：从项目面板跳转到总资金走向
  const handleJumpToFinancialTotal = (projectId: string) => {
    navigate(flowFinancialTabPath('total', projectId));
  };

  // 总资金走向点击项目：选中(持久化)并切到项目资金分析
  const handleSelectProjectFromTotal = (id: string) => {
    writeLastProjectId(id);
    navigate(flowFinancialTabPath('project', id));
  };

  // 财务中心点击镜头明细：跳任务面板(制作类)并以 code 作为搜索词定位任务
  const handleJumpToShotTasks = (projectId: string, code: string) => {
    navigate(`${flowWorkUnitsCategoryPath('production', projectId)}?q=${encodeURIComponent(code)}`);
  };

  // 时间段绑定任务候选（unit 粒度，含 0 段任务）：供时间线 SpanAssignDialog 搜索
  // 单项目模式下只显示该项目的任务
  const assignableUnits = useMemo(() => {
    const views = flow.soloProjectId
      ? flow.workUnitViews.filter((wuv) => wuv.unit.projectId === flow.soloProjectId)
      : flow.workUnitViews;
    return views.map((wuv) => ({
      unitId: wuv.unit.id,
      // 历史数据 name/code 可能为 null，源头规整为空串，下游不再防御
      name: wuv.unit.name ?? '',
      code: wuv.unit.code ?? '',
      projectId: wuv.unit.projectId,
      assigneeId: wuv.unit.assigneeId,
      workKindId: wuv.unit.workKindId,
      spanCount: wuv.timeSpans?.length ?? 0,
    }));
  }, [flow.workUnitViews, flow.soloProjectId]);

  if (flow.isLoading) {
    return <PageLoader mode="lottie" />;
  }

  // 加载中占位组件
  const LoadingFallback = () => (
    <div className="flex h-full items-center justify-center">
      <div className="text-center">
        <LoadingSpinner size="md" className="mx-auto" />
      </div>
    </div>
  );

  const renderContent = () => {
    switch (flow.currentView) {
      case 'dashboard':
        return (
          <Suspense fallback={<LoadingFallback />}>
            <Dashboard
              workUnitViews={flow.workUnitViews}
              users={flow.users}
              projects={flow.projects}
            />
          </Suspense>
        );
      case 'timeline':
        return (
          <Suspense fallback={<LoadingFallback />}>
            <Timeline
              users={flow.users}
              userRates={flow.userRates}
              tasks={flow.legacyTasks}
              onUpdateTask={flow.handleUpdateTask}
              assignableUnits={assignableUnits}
              onAddTimeSpan={flow.handleAddTimeSpan}
              onSplitTask={flow.handleSplitTimeSpan}
              onTrimHolidaySpans={flow.handleTrimHolidaySpans}
              onDeleteTask={flow.handleDeleteWorkUnit}
              onRemoveTimeSpan={flow.handleRemoveTimeSpan}
              projects={flow.projects}
              currentUserAuthority={flow.currentAuthority}
              startDate={START_OF_WEEK}
              soloProjectId={flow.soloProjectId}
              setSoloProjectId={flow.setSoloProjectId}
            />
          </Suspense>
        );
      case 'status':
        return (
          <Suspense fallback={<LoadingFallback />}>
            <StatusPanel
              users={flow.users}
              workUnitViews={flow.workUnitViews}
              projects={flow.projects}
              currentUserId={flow.currentUserId}
            />
          </Suspense>
        );
      case 'financial':
        return (
          <Suspense fallback={<LoadingFallback />}>
            <FinancialCenter
              workUnitViews={flow.workUnitViews}
              users={flow.users}
              userRates={flow.userRates}
              projects={flow.projects}
              selectedProjectId={flow.soloProjectId ?? undefined}
              activeTab={financialTab}
              onTabChange={(tab) =>
                navigate(flowFinancialTabPath(tab, projectId ?? undefined))
              }
              onSelectProject={handleSelectProjectFromTotal}
              onJumpToShot={handleJumpToShotTasks}
            />
          </Suspense>
        );
      case 'vendors':
        return (
          <Suspense fallback={<LoadingFallback />}>
            <VendorPanel
              users={flow.users}
              vendors={flow.vendors}
              projects={flow.projects}
              workUnitViews={flow.workUnitViews}
              selectedProjectId={flow.soloProjectId ?? undefined}
              onAddWorkUnit={flow.handleAddWorkUnit}
              onUpdateWorkUnit={flow.handleUpdateWorkUnit}
              onDeleteWorkUnit={flow.handleDeleteWorkUnit}
            />
          </Suspense>
        );
      case 'projects':
        return (
          <Suspense fallback={<LoadingFallback />}>
            <ProjectList
              workUnitViews={flow.workUnitViews}
              projects={flow.projects}
              users={flow.users}
              userRates={flow.userRates}
              onAddProject={flow.handleAddProject}
              onUpdateProject={flow.handleUpdateProject}
              onToggleStatus={flow.handleToggleProjectStatus}
              onDeleteProject={flow.handleDeleteProject}
              onToggleFavorite={flow.handleToggleFavorite}
              onJumpToProject={handleJumpToProject}
              onJumpToWorkUnits={handleJumpToWorkUnits}
              onJumpToFinancial={handleJumpToFinancial}
              onJumpToFinancialTotal={handleJumpToFinancialTotal}
              favorites={flow.favorites}
            />
          </Suspense>
        );
      case 'work-units':
        return (
          <Suspense fallback={<LoadingFallback />}>
            <WorkUnitList
              workUnitViews={flow.workUnitViews}
              users={flow.users}
              userRates={flow.userRates}
              projects={flow.projects}
              vendors={flow.vendors}
              selectedProjectId={projectId}
              activeCategory={category}
              initialFilterText={taskSearchQuery}
              onCategoryChange={(cat) =>
                navigate(flowWorkUnitsCategoryPath(cat, projectId ?? undefined))
              }
              onAddWorkUnit={flow.handleAddWorkUnit}
              onUpdateWorkUnit={flow.handleUpdateWorkUnit}
              onAddTimeSpan={flow.handleAddTimeSpan}
              onUpdateTimeSpan={flow.handleUpdateTimeSpan}
              onRemoveTimeSpan={flow.handleRemoveTimeSpan}
              onDeleteWorkUnit={flow.handleDeleteWorkUnit}
              onBulkDeleteWorkUnits={flow.handleBulkDeleteWorkUnits}
              onRefresh={flow.refreshWorkUnits}
            />
          </Suspense>
        );
      case 'team':
        return (
          <Suspense fallback={<LoadingFallback />}>
            <TeamList
              users={flow.users}
              userRates={flow.userRates}
              vendors={flow.vendors}
              workUnitViews={flow.workUnitViews}
              currentUserAuthority={flow.currentAuthority}
              onUpdateUser={flow.handleUpdateUser}
              onAddUser={flow.handleAddUser}
              onAddUserRate={flow.handleAddUserRate}
              onUpdateUserRate={flow.handleUpdateUserRate}
              onDeleteUserRate={flow.handleDeleteUserRate}
              onUpdateVendor={flow.handleUpdateVendor}
              onAddVendor={flow.handleAddVendor}
              onDeleteUser={flow.handleDeleteUser}
              onDeleteVendor={flow.handleDeleteVendor}
            />
          </Suspense>
        );
      case 'debug':
        return (
          <Suspense fallback={<LoadingFallback />}>
            <DebugPanel />
          </Suspense>
        );
      default:
        return (
          <Suspense fallback={<LoadingFallback />}>
            <Timeline
              users={flow.users}
              userRates={flow.userRates}
              tasks={flow.legacyTasks}
              onUpdateTask={flow.handleUpdateTask}
              assignableUnits={assignableUnits}
              onAddTimeSpan={flow.handleAddTimeSpan}
              onSplitTask={flow.handleSplitTimeSpan}
              onTrimHolidaySpans={flow.handleTrimHolidaySpans}
              onDeleteTask={flow.handleDeleteWorkUnit}
              onRemoveTimeSpan={flow.handleRemoveTimeSpan}
              projects={flow.projects}
              currentUserAuthority={flow.currentAuthority}
              startDate={START_OF_WEEK}
              soloProjectId={flow.soloProjectId}
              setSoloProjectId={flow.setSoloProjectId}
            />
          </Suspense>
        );
    }
  };

  return (
    <div className="flex flex-col h-screen bg-white dark:bg-gray-900 font-sans text-gray-900 dark:text-gray-100 overflow-hidden">
      <TopBar
        currentView={view}
        settingsTab={flow.settingsTab}
        onChangeView={handleChangeView}
        onOpenSettings={handleOpenSettings}
        projects={flow.projects}
        users={flow.users}
        currentUserId={flow.currentUserId}
        selectedProjectId={projectId ?? ''}
        onSelectProject={handleSelectProject}
      />
      <div className="flex-1 flex flex-col min-w-0 relative">
        <div className="absolute inset-0 flex flex-col overflow-hidden min-h-0">
          {/* 页面级权限门控: 按当前 view 从 NAV_PERMISSION_MAP 取 READ 权限码 */}
          <PermissionGate codes={NAV_PERMISSION_MAP[flow.currentView] ?? []} mode="any">
            {renderContent()}
          </PermissionGate>
        </div>
      </div>
    </div>
  );
}
