import React, { useRef, useState } from 'react';
import { Bug, Database, Eye, Sun, Moon } from 'lucide-react';
import { DEBUG_REGISTRY } from './registry';
import { DEBUG_KIND_ORDER, DEBUG_SECTION_ORDER } from './types';
import { OutlineNav } from './components/OutlineNav';
import { DocSection } from './components/DocSection';
import { useScrollSpy } from './hooks/useScrollSpy';

/**
 * 职责：组件文档页布局壳 —— 左侧大纲 + 右侧 React 文档风控件介绍 + 页面级明暗切换。
 * 场景：Flow `debug` 视图（/flow/debug/p/:projectId）。
 * 可替换性：壳零业务 state；控件清单来自 registry（数据），demo 自包含（策略）。
 *           明暗切换仅在本壳根容器 toggle `dark` class（祖先选择器生效），不影响全局。
 */

// 锚点 id 列表：模块级常量，避免每次 render 重建导致 scrollspy observer 抖动
const SECTION_IDS = DEBUG_REGISTRY.map((doc) => doc.id);

export const DebugPanel: React.FC = () => {
  const [isDark, setIsDark] = useState(false);
  const scrollRef = useRef<HTMLElement>(null);
  const activeId = useScrollSpy(scrollRef, SECTION_IDS);

  return (
    <div
      className={isDark ? 'dark flex-1 min-h-0 flex' : 'flex-1 min-h-0 flex'}
      style={{ colorScheme: isDark ? 'dark' : 'light' }}
    >
      <div className="flex w-full h-full bg-gray-50 dark:bg-gray-950">
        {/* 左侧大纲 */}
        <OutlineNav docs={DEBUG_REGISTRY} activeId={activeId} />

        {/* 右侧文档区 */}
        <main ref={scrollRef} className="flex-1 overflow-auto custom-scrollbar">
          <div className="max-w-5xl mx-auto px-8 py-8">
            {/* Header */}
            <div className="flex items-center justify-between mb-10">
              <div>
                <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-3">
                  <div className="p-2 bg-black dark:bg-white rounded-xl">
                    <Bug size={24} className="text-white dark:text-black" />
                  </div>
                  组件文档
                </h1>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                  系统核心 UI 控件、弹窗及调试工具的交互预览。
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  className="px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors flex items-center gap-2"
                >
                  <Database size={14} /> 清除缓存
                </button>
                <button
                  type="button"
                  className="px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors flex items-center gap-2"
                >
                  <Eye size={14} /> 刷新数据
                </button>
                <button
                  type="button"
                  onClick={() => setIsDark((v) => !v)}
                  className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-xl text-xs font-bold shadow-lg shadow-blue-500/20 transition-all flex items-center gap-2"
                >
                  {isDark ? <Sun size={14} /> : <Moon size={14} />}
                  {isDark ? '亮色' : '暗色'}
                </button>
              </div>
            </div>

            {/* 按 kind → section 两级渲染文档 */}
            <div className="space-y-12">
              {DEBUG_KIND_ORDER.flatMap((kind) =>
                DEBUG_SECTION_ORDER[kind].map((section) => {
                  const docs = DEBUG_REGISTRY.filter((doc) => doc.kind === kind && doc.section === section);
                  if (docs.length === 0) {
                    return null;
                  }
                  const heading = kind === '调试工具' ? '调试工具' : `${kind} · ${section}`;
                  return (
                    <div key={`${kind}-${section}`}>
                      <div className="flex items-center gap-2 mb-6">
                        <div className="w-1 h-5 bg-blue-500 rounded-full" />
                        <h2 className="text-lg font-bold text-gray-900 dark:text-white">{heading}</h2>
                        <span className="text-xs text-gray-400 dark:text-gray-500 ml-1">
                          {docs.length} 个组件
                        </span>
                      </div>
                      <div className="space-y-12">
                        {docs.map((doc) => (
                          <DocSection key={doc.id} doc={doc} />
                        ))}
                      </div>
                    </div>
                  );
                }),
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};
