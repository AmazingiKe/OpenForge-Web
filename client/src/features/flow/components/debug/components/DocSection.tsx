import React from 'react';
import type { ComponentDoc, DebugKind } from '../types';

/**
 * 职责：单个控件的文档条目骨架（锚点 + 标题 + 分类标签 + 描述 + Live Demo）。
 * 场景：右侧文档区逐条渲染，React 官文风格。
 * 可替换性：机制组件，控件差异全由 doc 数据 + doc.Demo（策略）注入，自身无 if(业务) 分支。
 */
interface DocSectionProps {
  doc: ComponentDoc;
}

/** 按 kind 三色：公用=中性灰、业务=蓝、调试工具=琥珀，使三类一眼可辨 */
const kindChipClass = (kind: DebugKind): string => {
  if (kind === '公用') {
    return 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-300 border-gray-200 dark:border-gray-600';
  }
  if (kind === '业务') {
    return 'bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800';
  }
  return 'bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800';
};

/** chip 文案：调试工具自成一类不带 section；公用/业务带子分组 */
const kindChipLabel = (kind: DebugKind, section: string): string => {
  if (kind === '调试工具') {
    return '调试工具';
  }
  return `${kind} · ${section}`;
};

export const DocSection: React.FC<DocSectionProps> = ({ doc }) => {
  const { id, name, kind, section, description, Demo } = doc;

  return (
    <section id={id} className="scroll-mt-6">
      {/* 标题行 */}
      <div className="flex items-center gap-3 mb-1.5">
        <h3 className="text-xl font-bold text-gray-900 dark:text-white font-mono">{name}</h3>
        <span className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wider border ${kindChipClass(kind)}`}>
          {kindChipLabel(kind, section)}
        </span>
      </div>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">{description}</p>

      {/* Live Demo */}
      <div>
        <h4 className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-2">
          预览
        </h4>
        <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6">
          <Demo />
        </div>
      </div>
    </section>
  );
};
