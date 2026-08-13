/**
 * 职责: 全局顶栏 —— 左 应用切换 / 中 当前模块导航 / 右 用户菜单
 * 场景: MainLayout 顶部，所有未自带 TopBar 的模块共享一条 bar
 * 可替换性: nav 渲染由 shared/constants/apps#MODULE_NAV_REGISTRY 驱动；
 *           feature 可通过 useTopBarSlot 用 portal 投递 center/right 节点
 */
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation, NavLink } from 'react-router-dom';
import {
  FORGE_APPS,
  MODULE_NAV_REGISTRY,
  getCurrentAppId,
  shouldRenderGlobalSwitchBar,
} from '@/shared/constants/apps';
import { AppSwitchMenu, UserMenu } from './menus';
import { useTopBarSlotTargets } from './TopBarSlots';

export const GlobalSwitchBar: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { setCenterRef, setRightRef } = useTopBarSlotTargets();

  const centerDivRef = useRef<HTMLDivElement | null>(null);
  const rightDivRef = useRef<HTMLDivElement | null>(null);
  const [centerHasPortal, setCenterHasPortal] = useState(false);

  const shouldRender = shouldRenderGlobalSwitchBar(location.pathname);

  // 关键：deps 包含 shouldRender —— 切到无 bar 路由再切回时，refs 必须重新注册到 context
  // 否则 effect 永远只跑一次，被 return null 路由清空的 refs 永远拉不回来
  useEffect(() => {
    if (!shouldRender) {
      setCenterRef(null);
      setRightRef(null);
      setCenterHasPortal(false);
      return;
    }
    setCenterRef(centerDivRef.current);
    setRightRef(rightDivRef.current);
    const el = centerDivRef.current;
    if (!el) return;
    const sync = () => setCenterHasPortal(el.childElementCount > 0);
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(el, { childList: true });
    return () => {
      mo.disconnect();
    };
  }, [shouldRender, setCenterRef, setRightRef]);

  if (!shouldRender) {
    return null;
  }

  const currentApp = getCurrentAppId(location.pathname);
  const navItems = MODULE_NAV_REGISTRY[currentApp] ?? [];

  const handleAppSwitch = (appId: string, route: string, isExternal?: boolean, url?: string) => {
    if (isExternal === true && typeof url === 'string') {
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
        <AppSwitchMenu currentApp={currentApp} apps={FORGE_APPS} onAppSwitch={handleAppSwitch} />
      </div>

      <div className="flex-1 min-w-0 flex items-center justify-center h-full gap-2.5">
        {/* portal target：display:contents 不参与盒模型但保留子节点流式布局 */}
        <div ref={centerDivRef} className="contents" />
        {centerHasPortal
          ? null
          : navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end === true}
                className={({ isActive }) => {
                  const base =
                    'px-3 h-full text-[12px] font-medium transition-all duration-200 flex items-center whitespace-nowrap border-b-2';
                  if (isActive) {
                    return `${base} text-text-base dark:text-text-inverse border-text-base dark:border-text-inverse`;
                  }
                  return `${base} text-text-muted hover:text-text-base border-transparent`;
                }}
              >
                {item.label}
              </NavLink>
            ))}
      </div>

      <div className="flex items-center justify-end gap-3 w-[260px] shrink-0">
        {/* portal target：feature 注入的 right 内容（如 AdFlow 导出 icon / 项目下拉） */}
        <div ref={rightDivRef} className="contents" />
        {/* 不传 view/onChange/onOpenSettings —— UserMenu 内部走 navigate(ROUTES.SETTINGS) 兜底 */}
        <UserMenu />
      </div>
    </div>
  );
};
