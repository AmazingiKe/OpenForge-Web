import React, { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/shared/context/AuthContext';
import { Avatar } from '@/shared/components/Avatar';
import { AccountHome } from '../components/AccountHome';
import { ProfileInfo } from '../components/ProfileInfo';
import { AccountSecurity } from '../components/AccountSecurity';
import { Preferences } from '../components/Preferences';
import { LoginSessions } from '../components/LoginSessions';

/**
 * 个人中心 (Apple 账户外观)
 *
 * 职责: /account/* 路由出口; 顶栏 (账户标题 + 退出按钮) + 左侧身份栏 + 右侧内容区
 * 场景: 个人首页 / 个人信息 / 登录和安全 / 偏好 / 登录设备
 * 可替换性:
 *   - 侧栏配置以数组驱动, 新增 tab 只改 ACCOUNT_TABS
 *   - 渲染派发用 switch, 替换组件不影响布局
 * 设计参考: Apple 账户 (appleid.apple.com) 个人信息页
 *   - 顶部细分隔线 + 标题 + 退出按钮
 *   - 左侧纯文字菜单, active = Apple 蓝 + 加粗
 *   - 整页 #ffffff 底, 无侧栏分隔线, 卡片靠极淡边框区分
 * 备注: /flow 与 /settings 自带 TopBar, 其他模块复用 GlobalSwitchBar; 此处不再渲染 TopBar
 */

type AccountTabId = 'home' | 'info' | 'security' | 'preferences' | 'sessions';

interface AccountTab {
  id: AccountTabId;
  label: string;
}

const ACCOUNT_TABS: AccountTab[] = [
  { id: 'home', label: '账户首页' },
  { id: 'info', label: '个人信息' },
  { id: 'security', label: '登录和安全' },
  { id: 'preferences', label: '偏好设置' },
  { id: 'sessions', label: '登录设备' },
];

const DEFAULT_TAB: AccountTabId = 'home';

export default function AccountPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser: me, logout } = useAuth();

  const segments = location.pathname.split('/').filter(Boolean);
  const last = segments[segments.length - 1];
  const currentTab: AccountTabId = (ACCOUNT_TABS.some((t) => t.id === last) ? last : DEFAULT_TAB) as AccountTabId;

  useEffect(() => {
    if (location.pathname === '/account' || location.pathname === '/account/') {
      navigate(`/account/${DEFAULT_TAB}`, { replace: true });
    }
  }, [location.pathname, navigate]);

  const renderContent = () => {
    switch (currentTab) {
      case 'home':
        return <AccountHome />;
      case 'info':
        return <ProfileInfo />;
      case 'security':
        return <AccountSecurity />;
      case 'preferences':
        return <Preferences />;
      case 'sessions':
        return <LoginSessions />;
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface-elevated font-sans text-account-text">
      {/* 顶部条: 返回按钮 + 账户标题 + 退出按钮 */}
      <header className="flex items-center justify-between px-12 pt-8 pb-6 border-b border-account-border">
        <div className="flex items-center gap-4">
          {/* 返回上一页; 全屏布局无导航壳, 需自带返回入口 */}
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="返回"
            className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-account-muted transition-colors hover:bg-account-border/40 hover:text-account-text"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} />
            返回
          </button>
          <h1 className="text-xl font-semibold tracking-tight">账户</h1>
        </div>
        <button
          type="button"
          onClick={() => { void logout(); }}
          className="rounded-full px-4 py-1.5 text-sm font-medium text-text-inverse bg-account-accent transition-opacity hover:opacity-90"
        >
          退出登录
        </button>
      </header>

      {/* 主体: 左身份栏 + 右内容区 */}
      <div className="flex flex-1 overflow-hidden">
        <aside className="w-72 flex-shrink-0 px-12 pt-12 pb-8">
          <div className="flex flex-col items-start">
            <Avatar
              src={me?.avatar}
              name={me?.name}
              seed={me?.userId}
              size={80}
            />
            <div className="mt-4 text-base font-semibold truncate max-w-full">
              {me?.name || me?.nickname || '未登录'}
            </div>
            {me?.email && (
              <div className="mt-1 text-sm text-account-muted truncate max-w-full">
                {me.email}
              </div>
            )}
          </div>

          <nav className="mt-10 flex flex-col gap-4">
            {ACCOUNT_TABS.map((tab) => {
              const active = currentTab === tab.id;
              // active = Apple 蓝 + 加粗; 非 active = 主文字 + 常规字重
              let navTone: string;
              if (active) {
                navTone = 'text-account-accent font-semibold';
              } else {
                navTone = 'text-account-text font-normal';
              }
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigate(`/account/${tab.id}`)}
                  className={`text-left text-[15px] leading-none ${navTone}`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="flex-1 overflow-auto">
          {/* 内容在右侧区域水平居中, 避免视觉重心偏左 */}
          <div className="mx-auto w-full max-w-3xl">
            {renderContent()}
          </div>
        </main>
      </div>
    </div>
  );
}
