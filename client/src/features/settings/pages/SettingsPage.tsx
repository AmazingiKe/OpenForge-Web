import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Settings, Users, Building2, Layers, FolderTree, ChevronRight, Tags, GitBranch, Box, BrainCircuit, SlidersHorizontal, Clapperboard, Workflow, Anchor, SlidersVertical, Shield, KeyRound } from 'lucide-react';
import { SalvageSettingsManager } from '../../salvage/components/settings/SalvageSettingsManager';
import { useFlow } from '../../flow/FlowProvider';
import { TopBar } from '@/shared/components/TopBar';
import { CategoryManager } from '../components/CategoryManagerNew';
import { DepartmentManager } from '../components/DepartmentManagerNew';
import { OutsourceManager } from '../components/OutsourceManagerNew';
import { PipelineStepManager } from '../components/PipelineStepManagerNew';
import { AIProviderManager } from '../components/AIProviderManager';
import { ProjectTypeCategoryManager } from '../components/ProjectTypeCategoryManager';
import { WorkKindManager } from '../components/WorkKindManager';
import { RolePermissionManager } from '../components/RolePermissionManager';
import { PermissionGate } from '@/shared/auth/PermissionGate';
import { SETTINGS_PAGE_PERMISSION } from '@/shared/constants/nav';

// 所有类型管理子项
type TypeSubCategory =
  | 'user-types'
  | 'vendor-types'
  | 'task-status'
  | 'project-types'
  | 'departments'
  | 'outsource'
  | 'pipeline'
  | 'work-kinds'
  | 'ai-providers'
  | 'salvage-config'
  | 'role-permissions';

// 完整的标签类型
export type SettingsTab = 'type-management' | 'ai-management' | TypeSubCategory;

// 子项配置
interface SubTabConfig {
  id: TypeSubCategory;
  label: string;
  icon: React.ElementType;
  description: string;
}

// 类型管理下的所有子项
const typeManagementSubs: SubTabConfig[] = [
  { id: 'user-types', label: '用户类型', icon: Users, description: '管理用户类型分类' },
  { id: 'vendor-types', label: '供应商类型', icon: Building2, description: '管理供应商类型分类' },
  { id: 'task-status', label: '任务状态', icon: Layers, description: '管理任务状态分类' },
  { id: 'project-types', label: '项目类型', icon: Clapperboard, description: '管理项目类型分类' },
  { id: 'departments', label: '部门管理', icon: FolderTree, description: '管理组织架构' },
  { id: 'outsource', label: '外包分类', icon: Box, description: '管理外包业务分类' },
  { id: 'pipeline', label: '制作环节', icon: GitBranch, description: '管理制作流程环节' },
  { id: 'work-kinds', label: '业务分类', icon: Workflow, description: '管理业务分类' },
];

// 父级配置
const parentTabs: ParentTabConfig[] = [
  {
    id: 'type-management',
    label: '类型管理',
    icon: Tags,
    children: typeManagementSubs,
  },
  {
    id: 'ai-management',
    label: '大模型管理',
    icon: BrainCircuit,
    children: [
      { id: 'ai-providers', label: '大模型配置', icon: SlidersHorizontal, description: '管理大模型配置' },
    ],
  },
];

// 父级配置
interface ParentTabConfig {
  id: 'type-management' | 'ai-management';
  label: string;
  icon: React.ElementType;
  children: SubTabConfig[];
}

export default function SettingsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [isExpanded, setIsExpanded] = useState(true);
  const [isAIExpanded, setIsAIExpanded] = useState(true);
  const [isSalvageExpanded, setIsSalvageExpanded] = useState(true);
  const flow = useFlow();

  const handleOpenSettings = (tab: string) => {
    navigate(`/settings/${tab}`);
  };

  const handleChangeView = (view: string) => {
    navigate(`/flow/${view}`);
  };

  // 从 URL 解析当前 tab（从路径最后一部分获取）
  const currentTab = location.pathname.split('/').pop() || 'type-management';

  // 重定向逻辑：/settings -> /settings/user-types
  useEffect(() => {
    if (location.pathname === '/settings' || location.pathname === '/settings/') {
      navigate('/settings/user-types', { replace: true });
    }
  }, [location.pathname, navigate]);

  // 判断当前是否在父级路由
  const isParentRoute = currentTab === 'type-management' || currentTab === 'ai-management';

  // 渲染内容
  const renderContent = () => {
    // 父级路由显示提示信息
    if (currentTab === 'type-management') {
      return (
        <div className="flex items-center justify-center h-full text-text-muted">
          <div className="text-center">
            <Tags className="w-12 h-12 mx-auto mb-4 text-text-muted" />
            <p className="text-lg">请从左侧选择类型管理子项</p>
          </div>
        </div>
      );
    }
    if (currentTab === 'ai-management') {
      return (
        <div className="flex items-center justify-center h-full text-text-muted">
          <div className="text-center">
            <BrainCircuit className="w-12 h-12 mx-auto mb-4 text-text-muted" />
            <p className="text-lg">请从左侧选择大模型管理子项</p>
          </div>
        </div>
      );
    }

    switch (currentTab) {
      case 'user-types':
        return <CategoryManager domain="USER_TYPE" title="用户类型" description="管理用户类型分类" />;
      case 'vendor-types':
        return <CategoryManager domain="VENDOR_TYPE" title="供应商类型" description="管理供应商类型分类" />;
      case 'task-status':
        return <CategoryManager domain="TASK_STATUS" title="任务状态" description="管理任务状态分类" />;
      case 'project-types':
        return <ProjectTypeCategoryManager title="项目类型" description="管理项目类型分类" />;
      case 'departments':
        return <DepartmentManager title="部门管理" description="管理组织架构和部门信息" />;
      case 'outsource':
        return <OutsourceManager title="外包分类" description="管理外包业务分类" />;
      case 'pipeline':
        return <PipelineStepManager />;
      case 'work-kinds':
        return <WorkKindManager title="业务分类" description="管理业务分类" />;
      case 'ai-providers':
        return <AIProviderManager />;
      case 'salvage-config':
        return <SalvageSettingsManager />;
      case 'role-permissions':
        return <RolePermissionManager />;
      default:
        return (
          <div className="flex items-center justify-center h-full text-text-muted">
            <div className="text-center">
              <Settings className="w-12 h-12 mx-auto mb-4 text-text-muted" />
              <p className="text-lg">选择设置项</p>
            </div>
          </div>
        );
    }
  };

  // 检查是否为当前 tab
  const isActiveTab = (tabId: string) => currentTab === tabId;

  return (
    <div className="flex flex-col h-screen bg-surface-elevated font-sans text-text-base overflow-hidden">
      <TopBar
        currentView="settings"
        settingsTab={flow.settingsTab}
        onChangeView={handleChangeView}
        onOpenSettings={handleOpenSettings}
        projects={flow.projects}
        users={flow.users}
        currentUserId={flow.currentUserId}
        showProjectSelector={false}
      />

      <div className="flex-1 flex flex-col min-w-0 relative">
        <div className="absolute inset-0 flex flex-col overflow-hidden min-h-0">
          <div className="flex flex-1 overflow-hidden">
            {/* Sidebar */}
            <aside className="w-64 bg-surface-base border-r border-border-base flex-shrink-0">
              <nav className="p-2">
                <div className="space-y-1">
                  <button
                    onClick={() => navigate('/settings/type-management')}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                      currentTab === 'type-management' ? 'bg-surface-border text-text-base' : 'text-text-base hover:bg-surface-border'
                    }`}
                  >
                    <Tags className="w-4 h-4 flex-shrink-0" />
                    <span className="text-sm font-medium flex-1">类型管理</span>
                    <ChevronRight
                      className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsExpanded(!isExpanded);
                      }}
                    />
                  </button>

                  {isExpanded && (
                    <div className="ml-4 pl-4 border-l border-border-base space-y-1">
                      {typeManagementSubs.map((sub) => (
                        <button
                          key={sub.id}
                          onClick={() => navigate(`/settings/${sub.id}`)}
                          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
                            isActiveTab(sub.id)
                              ? 'bg-primary-pale text-primary'
                              : 'text-text-secondary hover:bg-surface-subtle'
                          }`}
                        >
                          <sub.icon className="w-4 h-4 flex-shrink-0" />
                          <span className="text-sm">{sub.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1 mt-2">
                  <button
                    onClick={() => navigate('/settings/ai-management')}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                      currentTab === 'ai-management' ? 'bg-surface-border text-text-base' : 'text-text-base hover:bg-surface-border'
                    }`}
                  >
                    <BrainCircuit className="w-4 h-4 flex-shrink-0" />
                    <span className="text-sm font-medium flex-1">大模型管理</span>
                    <ChevronRight
                      className={`w-4 h-4 transition-transform ${isAIExpanded ? 'rotate-90' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsAIExpanded(!isAIExpanded);
                      }}
                    />
                  </button>

                  {isAIExpanded && (
                    <div className="ml-4 pl-4 border-l border-border-base space-y-1">
                      <button
                        onClick={() => navigate('/settings/ai-providers')}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
                          isActiveTab('ai-providers')
                            ? 'bg-primary-pale text-primary'
                            : 'text-text-secondary hover:bg-surface-subtle'
                        }`}
                      >
                        <SlidersHorizontal className="w-4 h-4 flex-shrink-0" />
                        <span className="text-sm">大模型配置</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* 权限管理 配置组 (v3 角色权限矩阵) */}
                <div className="space-y-1 mt-2">
                  <button
                    onClick={() => navigate('/settings/role-permissions')}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                      isActiveTab('role-permissions') ? 'bg-primary-pale text-primary' : 'text-text-base hover:bg-surface-border'
                    }`}
                  >
                    <Shield className="w-4 h-4 flex-shrink-0" />
                    <span className="text-sm font-medium flex-1">权限管理</span>
                    <KeyRound className="w-3.5 h-3.5 opacity-50" />
                  </button>
                </div>

                {/* Salvage 打捞 配置组 */}
                <div className="space-y-1 mt-2">
                  <button
                    onClick={() => setIsSalvageExpanded(!isSalvageExpanded)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors text-text-base hover:bg-surface-border"
                  >
                    <Anchor className="w-4 h-4 flex-shrink-0" />
                    <span className="text-sm font-medium flex-1">Salvage 打捞</span>
                    <ChevronRight
                      className={`w-4 h-4 transition-transform ${isSalvageExpanded ? 'rotate-90' : ''}`}
                    />
                  </button>

                  {isSalvageExpanded && (
                    <div className="ml-4 pl-4 border-l border-border-base space-y-1">
                      <button
                        onClick={() => navigate('/settings/salvage-config')}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
                          isActiveTab('salvage-config')
                            ? 'bg-primary-pale text-primary'
                            : 'text-text-secondary hover:bg-surface-subtle'
                        }`}
                      >
                        <SlidersVertical className="w-4 h-4 flex-shrink-0" />
                        <span className="text-sm">运行配置</span>
                      </button>
                    </div>
                  )}
                </div>
              </nav>
            </aside>

            {/* Main Content - tab 级权限门控 */}
            <main className="flex-1 overflow-auto bg-surface-subtle p-6">
              <PermissionGate codes={SETTINGS_PAGE_PERMISSION} mode="any">
                {renderContent()}
              </PermissionGate>
            </main>
          </div>
        </div>
      </div>
    </div>
  );
}
