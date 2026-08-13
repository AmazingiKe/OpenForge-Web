import React from 'react';
import { Ghost, ChevronDown, Check } from 'lucide-react';
import { Dropdown } from '../Dropdown';
import type { ForgeApp } from '@/shared/constants/apps';

/**
 * 应用切换菜单组件
 *
 * 职责: 提供应用间切换功能，支持内部路由跳转和外部链接打开
 * 场景: TopBar 中的应用切换器
 * 可替换性: 可独立使用或替换为其他导航方案
 *
 * App 接口字段说明:
 * - id: 应用唯一标识
 * - name: 显示名称
 * - icon: Lucide 图标组件 (可选)
 * - iconSrc: 图片图标路径 (可选，与 icon 二选一)
 * - description: 描述文字
 * - route: 内部路由路径 (isExternal 为 true 时忽略)
 * - isExternal: 是否为外部链接
 * - url: 外部链接地址
 * - isDivider: 是否为分隔符
 */

// 应用配置类型唯一定义在 shared/constants/apps.tsx (ForgeApp), 此处复用, 不再本地重声明

export interface AppSwitchMenuProps {
  currentApp: string;
  apps: ForgeApp[];
  onAppSwitch: (appId: string, route: string, isExternal?: boolean, url?: string) => void;
}

export const AppSwitchMenu: React.FC<AppSwitchMenuProps> = ({
  currentApp,
  apps,
  onAppSwitch,
}) => {
  const [isOpen, setIsOpen] = React.useState(false);

  // 当前应用：trigger 显示用；找不到时 fallback 到 Ghost + ForgeFlow（首次渲染兜底）
  const activeApp = apps.find((a) => a.id === currentApp);
  const ActiveIcon = activeApp?.icon ?? Ghost;
  const activeName = activeApp?.name ?? 'ForgeFlow';

  /**
   * 处理应用切换
   * 关闭下拉菜单并触发切换回调
   */
  const handleAppSwitch = (app: ForgeApp) => {
    setIsOpen(false);
    onAppSwitch(app.id, app.route ?? '', app.isExternal, app.url);
  };

  return (
    <Dropdown
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      align="left"
      className="w-60 py-1 text-text-base dark:text-text-base"
      trigger={
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2 text-text-base dark:text-text-inverse hover:text-text-secondary dark:hover:text-text-secondary transition-colors focus:outline-none px-2 py-1 rounded-md hover:bg-neutral-pale dark:hover:bg-surface-elevated"
        >
          <ActiveIcon size={18} className="text-text-base dark:text-text-inverse" />
          <span className="font-semibold tracking-tight text-[13px]">{activeName}</span>
          <ChevronDown
            size={10}
            className={`opacity-50 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
      }
    >
      <div className="px-3 py-2 text-[10px] font-bold text-neutral-fallback dark:text-text-muted uppercase tracking-wider border-b border-neutral-pale dark:border-surface-border mb-1">
        Switch Application
      </div>
      {apps.map((app) => {
        if (app.isDivider) {
          return (
            <div key={app.id} className="my-1 border-t border-neutral-pale dark:border-surface-border" />
          );
        }
        const isActive = currentApp === app.id;
        return (
          <button
            key={app.id}
            onClick={() => handleAppSwitch(app)}
            className={`w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors group ${
              isActive
                ? 'bg-neutral-pale dark:bg-surface-base'
                : 'hover:bg-neutral-light dark:hover:bg-surface-base'
            }`}
          >
            <div
              className={`p-1.5 rounded-md ${
                isActive
                  ? 'bg-text-base text-text-inverse dark:bg-text-inverse dark:text-text-base'
                  : 'bg-neutral-light text-neutral-fallback dark:bg-surface-base dark:text-text-muted group-hover:text-text-base dark:group-hover:text-text-inverse group-hover:bg-neutral-pale dark:group-hover:bg-surface-border'
              }`}
            >
              {app.iconSrc ? (
                <img src={app.iconSrc} alt="" className="w-4 h-4 scale-[1.5]" />
              ) : (
                app.icon && <app.icon size={16} />
              )}
            </div>
            <div className="flex flex-col">
              <span
                className={`text-[13px] font-medium ${
                  isActive ? 'text-text-base dark:text-text-inverse' : 'text-text-secondary dark:text-text-base'
                }`}
              >
                {app.name}
              </span>
              <span className="text-[10px] text-neutral-fallback dark:text-text-muted">{app.description}</span>
            </div>
            {isActive && <Check size={14} className="ml-auto text-text-base dark:text-text-inverse" />}
          </button>
        );
      })}
    </Dropdown>
  );
};
