import React from 'react';
import { ChevronRight, ChevronDown, Box } from 'lucide-react';
import type { DisplayTask, TaskCategory } from '../types';

interface CodeContainerGroupProps {
  subTasks: DisplayTask[];
  currentCategory: TaskCategory;
  collapsedContainers: Set<string>;
  onToggleContainer: (code: string) => void;
  calculateTotalCost: (tasks: DisplayTask[]) => number;
  renderRow: (task: DisplayTask) => React.ReactNode;
}

/** tbody 内容：非 Production 直接列表，Production 按 code 容器化 */
export function CodeContainerGroup({
  subTasks,
  currentCategory,
  collapsedContainers,
  onToggleContainer,
  calculateTotalCost,
  renderRow,
}: CodeContainerGroupProps) {
  if (currentCategory !== 'Production') {
    return <>{subTasks.map((task) => renderRow(task))}</>;
  }

  const codeGroups: Record<string, DisplayTask[]> = {};
  subTasks.forEach((t) => {
    const c = t.code || '无编码';
    if (!codeGroups[c]) codeGroups[c] = [];
    codeGroups[c].push(t);
  });

  return (
    <>
      {Object.entries(codeGroups).map(([code, codeTasks]) => {
        const isContainerCollapsed = collapsedContainers.has(code);
        const containerTotalCost = calculateTotalCost(codeTasks);
        return (
          <React.Fragment key={code}>
            <tr
              className="bg-gray-50/50 dark:bg-gray-800/40 border-t border-gray-100 dark:border-gray-700 first:border-t-0 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-colors"
              onClick={() => onToggleContainer(code)}
            >
              <td colSpan={9} className="px-6 py-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="text-gray-400">
                      {isContainerCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    </div>
                    <div className="w-6 h-6 rounded bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                      <Box size={14} />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest leading-none mb-1">任务容器</span>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black text-gray-700 dark:text-gray-200">{code}</span>
                        <span className="text-[10px] bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400 px-1.5 py-0.5 rounded-full font-bold">
                          {codeTasks.length} 环节
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">总成本</span>
                    <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                      ¥{Math.round(containerTotalCost).toLocaleString()}
                    </span>
                  </div>
                </div>
              </td>
            </tr>
            {!isContainerCollapsed && codeTasks.map((task) => renderRow(task))}
          </React.Fragment>
        );
      })}
    </>
  );
}
