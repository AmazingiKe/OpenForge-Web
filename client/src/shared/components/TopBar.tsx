import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { Project, User } from '@/shared/types';
import { FORGE_APPS, getCurrentAppId } from '@/shared/constants/apps';
import { AppSwitchMenu, ProjectSelectMenu, UserMenu } from './menus';
import { AgentChatDialog } from '@/features/flow/components/financial-center/AgentChatDialog';

export interface TopBarProps {
  currentView: string;
  settingsTab?: string;
  onChangeView: (view: string) => void;
  onOpenSettings?: (tab: string) => void;
  projects: Project[];
  users: User[];
  currentUserId: string;
  selectedProjectId?: string;
  onSelectProject?: (id: string) => void;
  /** 是否显示项目选择器：flow 工作区显示，全局设置等无项目上下文的页面隐藏 */
  showProjectSelector?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  currentView,
  settingsTab,
  onChangeView,
  onOpenSettings,
  projects,
  users,
  currentUserId,
  selectedProjectId,
  onSelectProject,
  showProjectSelector = true,
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  // AI 助手浮窗（全局呼出）：选中项目时注入其财务上下文
  const [agentOpen, setAgentOpen] = useState(false);
  const selectedProject = projects.find((p) => p.id === selectedProjectId);
  const agentTotalCost = selectedProject?.budget ?? 0;
  const agentStart = selectedProject?.startDate ?? '';
  const agentEnd = selectedProject?.deliveryDate ?? '';

  const navItems = [
    { id: 'status', label: '状态' },
    { id: 'timeline', label: '时间' },
    { id: 'vendors', label: '外包' },
    { id: 'work-units', label: '任务' },
    { id: 'financial', label: '资金' },
    { id: 'projects', label: '项目' },
    { id: 'team', label: '团队' },
  ];

  const currentApp = getCurrentAppId(location.pathname);
  const apps = FORGE_APPS;

  const handleAppSwitch = (appId: string, route: string, isExternal?: boolean, url?: string) => {
    if (isExternal && url) {
      window.open(url, '_blank');
      return;
    }
    if (appId !== currentApp && route) {
      navigate(route);
    }
  };

  return (
    <div className="h-[52px] bg-surface-base dark:bg-surface-base text-text-base dark:text-text-base flex items-center justify-between px-4 shrink-0 z-[60] shadow-sm select-none font-sans transition-colors duration-300">
      <div className="flex items-center w-[260px] shrink-0">
        <AppSwitchMenu currentApp={currentApp} apps={apps} onAppSwitch={handleAppSwitch} />
      </div>

      <div className="flex-1 min-w-0 flex items-center justify-center h-full gap-2.5">
        {navItems.map(item => {
          const isActive = currentView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onChangeView(item.id)}
              className={`px-3 h-full text-[12px] font-medium transition-all duration-200 flex items-center gap-2 whitespace-nowrap border-b-2 ${isActive ? 'text-text-base dark:text-text-inverse border-text-base dark:border-text-inverse' : 'text-text-muted dark:text-text-muted hover:text-text-base dark:hover:text-text-base border-transparent'}`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-3 w-[260px] shrink-0">
        {showProjectSelector && selectedProjectId !== undefined && onSelectProject && (
          <>
            <ProjectSelectMenu
              projects={projects}
              selectedProjectId={selectedProjectId}
              onSelectProject={onSelectProject}
            />

            <div className="h-3 w-px bg-neutral-pale dark:bg-surface-border" />
          </>
        )}

        <UserMenu
          currentView={currentView}
          settingsTab={settingsTab}
          onChangeView={onChangeView}
          onOpenSettings={onOpenSettings}
        />
      </div>

      {/* AI 助手：右下角悬浮球，点开为可拖拽浮窗；换项目后重开以刷新上下文 */}
      {!agentOpen && (
        <button
          onClick={() => setAgentOpen(true)}
          title="AI 助手"
          className="fixed bottom-6 right-6 z-50 w-12 h-12 rounded-full bg-gray-900 dark:bg-white text-white dark:text-gray-900 shadow-2xl ring-1 ring-black/10 dark:ring-white/20 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform animate-in fade-in zoom-in-50 duration-300 ease-out"
        >
          <Sparkles size={20} />
        </button>
      )}
      {agentOpen && (
        <AgentChatDialog
          key={selectedProjectId ?? 'no-project'}
          projectName={selectedProject?.name}
          projectId={selectedProjectId ?? undefined}
          totalCost={agentTotalCost}
          projectStart={agentStart}
          projectEnd={agentEnd}
          onClose={() => setAgentOpen(false)}
        />
      )}
    </div>
  );
};
