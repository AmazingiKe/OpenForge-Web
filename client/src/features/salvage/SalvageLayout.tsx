/**
 * 职责: Salvage 模块 Provider 壳 —— 包三个 lane Provider + 子路由出口
 * 场景: /salvage/* 父路由 element；二级导航已上移到 GlobalSwitchBar，本层不画 bar
 * 可替换性: 单一职责（仅 Provider 装配）；视觉/导航由 shared 层负责
 */
import { Outlet } from 'react-router-dom';
import { SalvageProviders } from './providers';

export default function SalvageLayout() {
  return (
    <SalvageProviders>
      <Outlet />
    </SalvageProviders>
  );
}
