import { Outlet } from 'react-router-dom';
import { GlobalSwitchBar } from '@/shared/components/GlobalSwitchBar';
import { TopBarSlotProvider } from '@/shared/components/TopBarSlots';
import { useRouteTitle } from '@/routes/titles';

export default function MainLayout() {
  // 全局标签页标题机制：随路由切换自动更新 document.title
  useRouteTitle();

  return (
    <TopBarSlotProvider>
      <div className="flex flex-col h-screen bg-surface-base">
        <GlobalSwitchBar />
        <main className="flex-1 overflow-auto min-h-0">
          <Outlet />
        </main>
      </div>
    </TopBarSlotProvider>
  );
}
