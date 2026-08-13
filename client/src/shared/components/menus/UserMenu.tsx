import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MessageSquare,
  UserCircle,
  Sliders,
  Shield,
  Bug,
  LogOut,
  LogIn,
} from 'lucide-react';
import { Dropdown } from '../Dropdown';
import { Avatar } from '../Avatar';
import { useAuth } from '@/shared/context/AuthContext';
import { usePermission } from '@/shared/auth/usePermission';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { ROUTES } from '@/routes/constants';

/**
 * 用户菜单
 *
 * 职责（机制）: 渲染头像/姓名 trigger + 下拉菜单结构
 * 场景: TopBar / GlobalSwitchBar 全局复用
 * 可替换性（策略）:
 *   - 登录态直接从 useAuth() 拿, 不依赖外部 prop (单一事实源)
 *   - 跳转目标走 ROUTES 常量, URL 变更只改 constants
 *   - 菜单分组: 个人 (/account/*) / 系统 (/settings) / 调试, 按区切割
 *   - 账号安全 / 登录设备 等细分页放在 account 内部 tab, 此菜单只暴露顶层入口
 *   - currentView / currentTab 仅用于"当前态"高亮 (Flow 内联视图可选)
 */

export interface UserMenuProps {
  // Flow 内联视图态 (可选): 用于"当前 tab"高亮; 不传则用 ROUTES 跳转
  currentView?: string;
  settingsTab?: string;
  onChangeView?: (view: string) => void;
  onOpenSettings?: (tab: string) => void;
}

export const UserMenu: React.FC<UserMenuProps> = ({
  currentView,
  onChangeView,
  onOpenSettings,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();
  const { currentUser, logout } = useAuth();
  const { hasPermission, isSuperAdmin } = usePermission();

  // v3: 设置页是单一权限码 (整页一对 VIEW/EDIT), VIEW 即可见入口
  const canSeeSettings = hasPermission(PERMISSIONS.SETTINGS.VIEW);
  // DEBUG 入口仅对 SUPER_ADMIN 开放
  const canSeeDebug = isSuperAdmin;

  const handleMenuItemClick = (action: () => void) => {
    action();
    setIsOpen(false);
  };

  // 跳转策略: 优先用 Flow 内联视图, 缺省走全局 ROUTES
  const gotoSettings = (tab?: string) => {
    if (onOpenSettings) {
      onOpenSettings(tab ?? 'type-management');
      return;
    }
    if (onChangeView) {
      onChangeView('settings');
      return;
    }
    navigate(ROUTES.SETTINGS);
  };

  const gotoDebug = () => {
    if (onChangeView) {
      onChangeView('debug');
      return;
    }
    navigate(ROUTES.SETTINGS);
  };

  const handleLogout = () => {
    setIsOpen(false);
    // logout 内部会清状态 + 跳 /auth/login (window.location.href)
    void logout();
  };

  const displayName = currentUser?.name || currentUser?.nickname || 'Guest';
  const displayEmail = currentUser?.email;

  return (
    <Dropdown
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      align="right"
      className="w-64 rounded-xl"
      trigger={
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2 cursor-pointer group pl-1 outline-none"
        >
          <Avatar
            src={currentUser?.avatar}
            name={currentUser?.name}
            seed={currentUser?.userId}
            size={28}
            className={`shadow-sm transition-all ${
              isOpen ? 'ring-2 ring-black/10 dark:ring-white/20' : 'opacity-90 group-hover:opacity-100'
            }`}
          />
          {/* 姓名仅在 md+ 屏显示, 避免顶栏拥挤 */}
          <span className="hidden md:inline text-xs font-medium text-text-base dark:text-text-inverse max-w-[120px] truncate">
            {displayName}
          </span>
        </button>
      }
    >
      {/* 头部: 头像 + 名 + 邮箱 */}
      <div className="p-4 border-b border-surface-border flex items-center gap-3">
        <Avatar
          src={currentUser?.avatar}
          name={currentUser?.name}
          seed={currentUser?.userId}
          size={40}
        />
        <div className="flex flex-col min-w-0 flex-1">
          <span className="font-bold text-text-base dark:text-text-inverse text-sm truncate">
            {displayName}
          </span>
          {displayEmail ? (
            <span className="text-[10px] text-text-muted truncate">{displayEmail}</span>
          ) : (
            <span className="text-[10px] text-text-muted">未登录</span>
          )}
        </div>
      </div>

      {/* 消息通知 (仅登录态有意义) */}
      {currentUser && (
        <div className="p-1">
          <button className="w-full flex items-center gap-3 px-3 py-2.5 text-xs text-text-secondary dark:text-text-base hover:bg-neutral-pale dark:hover:bg-surface-base rounded-lg transition-colors group">
            <MessageSquare size={14} className="text-text-muted group-hover:text-text-base dark:group-hover:text-text-inverse" />
            <span>消息通知</span>
            <span className="ml-auto bg-red-500 text-white text-[9px] px-1.5 py-0.5 rounded-full">3</span>
          </button>
        </div>
      )}

      {/* 分组1: 个人 (/account/*) - 仅暴露顶层入口, 细分页 (安全/设备) 在 account 内部 tab */}
      {currentUser && (
        <div className="p-1 border-t border-surface-border space-y-0.5">
          <MenuItem
            icon={UserCircle}
            label="个人中心"
            onClick={() => handleMenuItemClick(() => navigate(ROUTES.ACCOUNT_HOME))}
          />
          <MenuItem
            icon={Sliders}
            label="偏好设置"
            onClick={() => handleMenuItemClick(() => navigate(ROUTES.ACCOUNT_PREFERENCES))}
          />
        </div>
      )}

      {/* 分组2: 系统 + 调试 (按权限隐显) */}
      {currentUser && (canSeeSettings || canSeeDebug) && (
        <div className="p-1 border-t border-surface-border space-y-0.5">
          {canSeeSettings && (
            <MenuItem
              icon={Shield}
              label="系统设置"
              active={currentView === 'settings'}
              onClick={() => handleMenuItemClick(() => gotoSettings('type-management'))}
            />
          )}
          {canSeeDebug && (
            <MenuItem
              icon={Bug}
              label="DEBUG 调试"
              active={currentView === 'debug'}
              onClick={() => handleMenuItemClick(() => gotoDebug())}
            />
          )}
        </div>
      )}

      {/* 登录态切换: 已登录 → 退出 (红); 未登录 → 登录 (主色) */}
      <div className="p-1 border-t border-surface-border">
        {currentUser ? (
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 text-xs text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-surface-elevated hover:text-red-600 dark:hover:text-red-300 rounded-lg transition-colors"
          >
            <LogOut size={14} />
            <span>退出登录</span>
          </button>
        ) : (
          <button
            onClick={() => handleMenuItemClick(() => navigate(ROUTES.AUTH_LOGIN))}
            className="w-full flex items-center gap-3 px-3 py-2.5 text-xs text-primary hover:bg-primary-pale rounded-lg transition-colors"
          >
            <LogIn size={14} />
            <span>登录</span>
          </button>
        )}
      </div>
    </Dropdown>
  );
};

interface MenuItemProps {
  icon: React.ElementType;
  label: string;
  active?: boolean;
  onClick: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({ icon: Icon, label, active, onClick }) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs rounded-lg transition-colors group ${
      active
        ? 'bg-neutral-pale dark:bg-surface-base text-text-base dark:text-text-inverse font-medium'
        : 'text-text-secondary dark:text-text-base hover:bg-neutral-pale dark:hover:bg-surface-base'
    }`}
  >
    <Icon
      size={14}
      className={
        active
          ? 'text-text-base dark:text-text-inverse'
          : 'text-text-muted dark:text-text-muted group-hover:text-text-base dark:group-hover:text-text-inverse'
      }
    />
    <span>{label}</span>
  </button>
);
