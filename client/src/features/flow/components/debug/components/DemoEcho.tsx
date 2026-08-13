import React from 'react';

/**
 * 职责：demo 的状态实时回显框（虚线包裹的等宽文本）。
 * 场景：各 live demo 展示当前选中值/范围，反复复用。
 * 可替换性：纯展示，内容由 children 注入。
 */
interface DemoEchoProps {
  children: React.ReactNode;
}

export const DemoEcho: React.FC<DemoEchoProps> = ({ children }) => (
  <div className="mt-4 p-3 bg-gray-50 dark:bg-gray-900 rounded-lg border border-dashed border-gray-200 dark:border-gray-700">
    <span className="text-[10px] font-mono text-gray-500 dark:text-gray-400">{children}</span>
  </div>
);
