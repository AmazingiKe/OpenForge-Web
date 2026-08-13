/**
 * AdFlowProjectMenu
 * 职责：TopBar 项目下拉 —— 活动 / 归档分区 + 搜索 + 行级 ⚙ 设置 + 新建
 * 场景：AdFlowShell 通过 useTopBarSlot 投递到 GlobalSwitchBar 右侧（UserMenu 左）
 * 可替换性：所有打开操作通过 props 回调向上抛；视觉与 shared/ProjectSelectMenu 对齐
 *
 * 设计：机制 vs 策略——本组件只渲染列表 + 触发回调；Dialog 由 Shell 管控
 */
import { useEffect, useMemo, useState } from 'react';
import { Archive, Check, ChevronDown, Plus, Search, Settings, ArchiveX } from 'lucide-react';
import { Dropdown } from '@/shared/components/Dropdown';
import { useAdFlow } from '../../AdFlowProvider';
import type { AdFlowProject } from '@/shared/types/adflow';

interface AdFlowProjectMenuProps {
  onCreateProject: () => void;
  onOpenActiveSettings: (projectId: string) => void;
  onArchiveProject: (projectId: string) => void;
  onOpenArchivedSettings: (projectId: string) => void;
}

// 色板 key → 圆点颜色（与 ADFLOW_COLOR_SCHEMES.production 主色对齐）
const THEME_DOT: Record<string, string> = {
  gray: '#57534e',
  blue: '#2563eb',
  red: '#dc2626',
  green: '#16a34a',
  yellow: '#ca8a04',
  purple: '#7c3aed',
};

function themeDotColor(theme: string): string {
  return THEME_DOT[theme] ?? '#94a3b8';
}

function matchesQuery(p: AdFlowProject, q: string): boolean {
  if (!q) return true;
  const lower = q.toLowerCase();
  return (
    p.name.toLowerCase().includes(lower) ||
    (p.client ?? '').toLowerCase().includes(lower)
  );
}

function sortByCreatedDesc(list: AdFlowProject[]): AdFlowProject[] {
  return [...list].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });
}

export function AdFlowProjectMenu({
  onCreateProject,
  onOpenActiveSettings,
  onArchiveProject,
  onOpenArchivedSettings,
}: AdFlowProjectMenuProps) {
  const { projects, currentProjectId, switchProject } = useAdFlow();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');

  // 打开时清空搜索（与 ProjectSelectMenu 对齐）
  useEffect(() => {
    if (isOpen) setQuery('');
  }, [isOpen]);

  const { active, archived } = useMemo(() => {
    const a: AdFlowProject[] = [];
    const z: AdFlowProject[] = [];
    for (const p of projects) {
      if (!matchesQuery(p, query)) continue;
      if (p.isActive) {
        a.push(p);
      } else {
        z.push(p);
      }
    }
    return { active: sortByCreatedDesc(a), archived: sortByCreatedDesc(z) };
  }, [projects, query]);

  const current = projects.find((p) => p.id === currentProjectId) ?? null;

  return (
    <Dropdown
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      align="right"
      className="w-72 py-2 text-text-base dark:text-text-base"
      trigger={
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="flex items-center gap-2.5 text-[12px] font-medium text-text-secondary dark:text-text-base hover:text-text-base dark:hover:text-text-inverse transition-all bg-text-inverse dark:bg-surface-elevated hover:bg-surface-base dark:hover:bg-surface-overlay border border-surface-border px-3 py-1.5 rounded-lg shadow-sm"
        >
          <span
            className="w-2 h-2 rounded-full shadow-sm flex-shrink-0"
            style={{ backgroundColor: current ? themeDotColor(current.colorTheme) : '#8e8e93' }}
          />
          <span className="truncate max-w-[140px] tracking-tight">
            {current?.name ?? '无项目'}
          </span>
          <ChevronDown
            size={11}
            className={`opacity-40 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
      }
    >
      {/* 搜索 */}
      <div className="px-2 pb-2 border-b border-surface-border mb-1">
        <div className="relative">
          <Search
            size={12}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search..."
            autoFocus
            className="w-full bg-neutral-pale dark:bg-surface-base border border-transparent rounded-md pl-8 pr-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-text-muted transition-all text-text-base placeholder-text-muted"
          />
        </div>
      </div>

      <div className="max-h-[70vh] overflow-y-auto px-1 space-y-0.5 custom-scrollbar">
        {/* 活动项目 */}
        <div className="px-3 py-1.5 text-[10px] font-bold text-text-muted uppercase tracking-wider">
          活动项目
        </div>
        <div className="max-h-[260px] overflow-y-auto px-1 space-y-0.5 custom-scrollbar">
          {active.length === 0 ? (
            <div className="px-3 py-2 text-xs text-text-muted">暂无</div>
          ) : (
            active.map((p) => (
              <ProjectRow
                key={p.id}
                project={p}
                isCurrent={p.id === currentProjectId}
                onPick={() => {
                  switchProject(p.id);
                  setIsOpen(false);
                }}
                onSettings={() => {
                  setIsOpen(false);
                  onOpenActiveSettings(p.id);
                }}
                onArchive={() => {
                  onArchiveProject(p.id);
                }}
              />
            ))
          )}
        </div>

        {/* 归档项目 */}
        {archived.length > 0 ? (
          <>
            <div className="px-3 pt-3 pb-2">
              <div className="border-t border-surface-border" />
            </div>
            <div className="px-3 py-1 text-[10px] font-bold text-text-muted uppercase tracking-wider flex items-center gap-1.5">
              <Archive size={10} className="opacity-60" />
              归档项目
            </div>
            <div className="max-h-[260px] overflow-y-auto px-1 space-y-0.5 custom-scrollbar">
              {archived.map((p) => (
                <ProjectRow
                  key={p.id}
                  project={p}
                  isCurrent={p.id === currentProjectId}
                  muted
                  onPick={() => {
                    setIsOpen(false);
                    onOpenArchivedSettings(p.id);
                  }}
                  onSettings={() => {
                    setIsOpen(false);
                    onOpenArchivedSettings(p.id);
                  }}
                />
              ))}
            </div>
          </>
        ) : null}

        {/* 新建 */}
        <div className="px-3 pt-3 pb-2">
          <div className="border-t border-surface-border" />
        </div>
        <button
          type="button"
          onClick={() => {
            setIsOpen(false);
            onCreateProject();
          }}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs rounded-md text-text-muted hover:bg-neutral-pale hover:text-text-base transition-colors"
        >
          <Plus size={12} />
          新建项目
        </button>
      </div>
    </Dropdown>
  );
}

// ============================================================================
// 项目行
// ============================================================================

interface ProjectRowProps {
  project: AdFlowProject;
  isCurrent: boolean;
  muted?: boolean;
  onPick: () => void;
  onSettings: () => void;
  onArchive?: () => void;
}

function ProjectRow({ project, isCurrent, muted, onPick, onSettings, onArchive }: ProjectRowProps) {
  const baseClass = isCurrent
    ? 'bg-surface-base text-text-base font-medium'
    : 'text-text-muted hover:bg-neutral-pale hover:text-text-base';
  const opacityClass = muted === true ? 'opacity-60 hover:opacity-100' : '';

  return (
    <div
      className={`group w-full flex items-center justify-between px-3 py-2 text-xs rounded-md transition-colors ${baseClass} ${opacityClass}`}
    >
      <button
        type="button"
        onClick={onPick}
        className="flex-1 flex items-center gap-2 truncate text-left min-w-0"
      >
        <span
          className="w-2 h-2 rounded-full shrink-0 shadow-sm"
          style={{ backgroundColor: themeDotColor(project.colorTheme) }}
        />
        <span className="flex flex-col min-w-0">
          <span className={`truncate leading-tight ${muted === true ? 'italic' : ''}`}>
            {project.name}
          </span>
          <span className="text-[10px] text-text-muted leading-tight font-normal">
            {project.startDate.slice(0, 10)} ~ {project.endDate.slice(0, 10)}
          </span>
        </span>
      </button>
      <div className="flex items-center gap-0.5 flex-shrink-0 ml-2">
        {isCurrent ? <Check size={12} className="mr-0.5" /> : null}
        {onArchive ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onArchive();
            }}
            className="p-1 rounded hover:bg-amber-100 hover:text-amber-700 text-text-muted opacity-0 group-hover:opacity-100 transition-opacity"
            title="归档项目"
          >
            <ArchiveX size={12} />
          </button>
        ) : null}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSettings();
          }}
          className="p-1 rounded hover:bg-surface-border/60 opacity-0 group-hover:opacity-100 transition-opacity"
          title="项目设置"
        >
          <Settings size={12} />
        </button>
      </div>
    </div>
  );
}
