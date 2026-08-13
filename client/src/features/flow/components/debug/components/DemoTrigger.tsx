import React from 'react';

/**
 * 职责：打开业务弹窗的触发按钮（统一布局，配色由调用方注入）。
 * 场景：dialog 类 demo 的「打开/创建/编辑」按钮。
 * 可替换性：机制提供布局，策略（配色 className）由业务注入，不在内部写死 if(业务)。
 */
interface DemoTriggerProps {
  onClick: () => void;
  /** 配色策略：如 `bg-indigo-600 text-white hover:bg-indigo-700` */
  className: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}

export const DemoTrigger: React.FC<DemoTriggerProps> = ({ onClick, className, icon, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all ${className}`}
  >
    {icon}
    {children}
  </button>
);
