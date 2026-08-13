import React from 'react';
import type { ComponentDoc, DebugKind } from '../types';
import { DEBUG_KIND_ORDER, DEBUG_SECTION_ORDER } from '../types';

/**
 * 职责：左侧 sticky 大纲，两级分类（kind → section）列出全部控件，高亮当前可视项，点击平滑滚动定位。
 * 场景：DebugPanel 左栏导航。
 * 可替换性：机制组件，分类顺序读 DEBUG_KIND/SECTION_ORDER，条目来自 docs 数据。
 */
interface OutlineNavProps {
  docs: ComponentDoc[];
  activeId: string;
}

const scrollToSection = (id: string): void => {
  const target = document.getElementById(id);
  if (!target) {
    return;
  }
  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

export const OutlineNav: React.FC<OutlineNavProps> = ({ docs, activeId }) => (
  <nav className="w-60 shrink-0 h-full overflow-auto custom-scrollbar border-r border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-4 py-6">
    <div className="space-y-7">
      {DEBUG_KIND_ORDER.map((kind) => {
        const sections = DEBUG_SECTION_ORDER[kind]
          .map((section) => ({ section, items: docs.filter((d) => d.kind === kind && d.section === section) }))
          .filter((entry) => entry.items.length > 0);
        if (sections.length === 0) {
          return null;
        }
        return <KindBlock key={kind} kind={kind} sections={sections} activeId={activeId} />;
      })}
    </div>
  </nav>
);

interface KindBlockProps {
  kind: DebugKind;
  sections: { section: string; items: ComponentDoc[] }[];
  activeId: string;
}

const KindBlock: React.FC<KindBlockProps> = ({ kind, sections, activeId }) => (
  <div>
    {/* kind 大标题 */}
    <p className="px-2 mb-2.5 text-xs font-bold text-gray-900 dark:text-gray-100">{kind}</p>
    <div className="space-y-4">
      {sections.map(({ section, items }) => (
        <div key={section}>
          {/* section 小标题：与 kind 同名（如调试工具）时省略 */}
          {section !== kind ? (
            <p className="px-2 mb-1.5 text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
              {section}
            </p>
          ) : null}
          <ul className="space-y-0.5">
            {items.map((doc) => (
              <OutlineItem key={doc.id} doc={doc} active={doc.id === activeId} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  </div>
);

interface OutlineItemProps {
  doc: ComponentDoc;
  active: boolean;
}

const OutlineItem: React.FC<OutlineItemProps> = ({ doc, active }) => (
  <li>
    <button
      type="button"
      onClick={() => scrollToSection(doc.id)}
      title={doc.name}
      className={
        active
          ? 'w-full flex items-baseline gap-1.5 overflow-hidden px-2 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-900/30'
          : 'w-full flex items-baseline gap-1.5 overflow-hidden px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors'
      }
    >
      {/* 中文为主：固定不压缩 */}
      <span
        className={
          active
            ? 'shrink-0 text-xs font-bold text-blue-600 dark:text-blue-400'
            : 'shrink-0 text-xs font-medium text-gray-700 dark:text-gray-300'
        }
      >
        {doc.cnName}
      </span>
      {/* 英文小字在旁：过长省略，永不换行 */}
      {doc.name !== doc.cnName ? (
        <span
          className={
            active
              ? 'min-w-0 truncate text-[10px] font-mono text-blue-400 dark:text-blue-500'
              : 'min-w-0 truncate text-[10px] font-mono text-gray-400 dark:text-gray-500'
          }
        >
          {doc.name}
        </span>
      ) : null}
    </button>
  </li>
);
