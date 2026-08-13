import React from 'react';
import { LoadingSpinner } from './LoadingSpinner';

/**
 * 后端重连遮罩
 *
 * 职责 (机制): 后端不可用 (5xx / 网络错误) 期间盖一层全屏遮罩, 提示"服务连接中",
 *   阻断用户在断连态下的误操作; 不做任何重连逻辑, 重连由 AuthContext 驱动
 * 场景: AuthContext 探测到 backendDown 时挂载, 后端恢复自动卸载
 * 可替换性: 纯展示组件, 文案 / 视觉可换; 不耦合任何业务或路由
 */
export function BackendReconnecting() {
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-white/80 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-4 px-8 py-6">
        <LoadingSpinner size="xl" />
        <div className="text-center">
          <p className="text-base font-medium text-zinc-800">服务连接中…</p>
          <p className="mt-1 text-sm text-zinc-500">后端暂时不可用, 恢复后将自动继续</p>
        </div>
      </div>
    </div>
  );
}
