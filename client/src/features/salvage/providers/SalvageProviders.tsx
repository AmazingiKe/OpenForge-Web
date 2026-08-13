/**
 * 职责: 将三个泳道 Provider 嵌套打包成统一入口
 * 场景: 路由层或 SalvagePage 一次性包裹整棵 Salvage 子树
 * 可替换性: 内部顺序按"数据上游 → 下游"组织；增删 Provider 不影响消费方 hook
 */
import type { ReactNode } from 'react';
import { RadarProvider } from './RadarProvider';
import { ArchiveProvider } from './ArchiveProvider';

export function SalvageProviders({ children }: { children: ReactNode }) {
  return (
    <RadarProvider>
      <ArchiveProvider>{children}</ArchiveProvider>
    </RadarProvider>
  );
}
