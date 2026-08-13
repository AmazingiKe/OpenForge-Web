import React from 'react';
import { Clock, Users, Package } from 'lucide-react';
import { useFlow } from '@/features/flow/FlowProvider';

/**
 * 职责：调试工具类的展示 demo（系统状态 / 资源统计）。
 * 场景：DebugPanel 右侧文档区「调试工具」分组。
 * 可替换性：纯展示，数据来自 useFlow。
 */

export const SystemStatusDemo: React.FC = () => (
  <div className="space-y-4">
    <div className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 border border-green-100 dark:border-green-800 rounded-xl">
      <div className="flex items-center gap-2">
        <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
        <span className="text-xs font-bold text-green-700 dark:text-green-400">后端连接正常</span>
      </div>
      <span className="text-[10px] font-mono text-green-600 dark:text-green-400">200 OK</span>
    </div>
    <div className="flex items-center justify-between p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-xl">
      <div className="flex items-center gap-2">
        <Clock size={14} className="text-blue-500" />
        <span className="text-xs font-bold text-blue-700 dark:text-blue-400">服务器时间</span>
      </div>
      <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">2026-02-11 19:30</span>
    </div>
  </div>
);

export const ResourceStatsDemo: React.FC = () => {
  const { users, projects } = useFlow();
  return (
    <div className="grid grid-cols-2 gap-4">
      <div className="p-3 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-700 flex flex-col items-center">
        <Users size={20} className="text-indigo-500 mb-1" />
        <span className="text-xl font-bold text-gray-900 dark:text-white">{users.length}</span>
        <span className="text-[10px] text-gray-400 dark:text-gray-500 font-bold uppercase">用户总数</span>
      </div>
      <div className="p-3 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-700 flex flex-col items-center">
        <Package size={20} className="text-emerald-500 mb-1" />
        <span className="text-xl font-bold text-gray-900 dark:text-white">{projects.length}</span>
        <span className="text-[10px] text-gray-400 dark:text-gray-500 font-bold uppercase">项目总数</span>
      </div>
    </div>
  );
};
