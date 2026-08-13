import React, { useState, useEffect } from 'react';
import { ChevronDown, Search, Check, Archive } from 'lucide-react';
import { Dropdown } from '../Dropdown';
import { Project } from '@/shared/types';

/**
 * 项目选择菜单组件
 *
 * 职责: 提供项目选择和搜索功能
 * 场景: TopBar 中的项目选择器
 * 可替换性: 可独立使用或替换为其他选择器方案
 */

export interface ProjectSelectMenuProps {
  projects: Project[];
  selectedProjectId: string;
  onSelectProject: (id: string) => void;
}

export const ProjectSelectMenu: React.FC<ProjectSelectMenuProps> = ({
  projects,
  selectedProjectId,
  onSelectProject,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const selectedProject = projects.find((p) => p.id === selectedProjectId);

  useEffect(() => {
    if (isOpen) setSearchQuery('');
  }, [isOpen]);

  const handleSelectProject = (id: string) => {
    onSelectProject(id);
    setIsOpen(false);
  };

  const activeProjects = projects
    .filter(
      (p) =>
        p.isActive &&
        (p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (p.code ?? '').toLowerCase().includes(searchQuery.toLowerCase()))
    )
    .sort((a, b) => {
      // 按创建时间降序排列（最新的在前）
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return timeB - timeA;
    });

  const archivedProjects = projects
    .filter(
      (p) =>
        !p.isActive &&
        (p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (p.code ?? '').toLowerCase().includes(searchQuery.toLowerCase()))
    )
    .sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return timeB - timeA;
    });

  return (
    <Dropdown
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      align="right"
      className="w-64 py-2 text-text-base dark:text-text-base"
      trigger={
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2.5 text-[12px] font-medium text-text-secondary dark:text-text-base hover:text-text-base dark:hover:text-text-inverse transition-all bg-text-inverse dark:bg-surface-elevated hover:bg-surface-base dark:hover:bg-surface-overlay border border-surface-border px-3 py-1.5 rounded-lg shadow-sm"
        >
          <div
            className="w-2 h-2 rounded-full shadow-sm"
            style={{ backgroundColor: selectedProject?.colorTheme || '#8e8e93' }}
          />
          <span className="truncate max-w-[120px] tracking-tight">
            {selectedProject?.name}
          </span>
          <ChevronDown
            size={11}
            className={`opacity-40 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
      }
    >
      <div className="px-2 pb-2 border-b border-surface-border mb-1">
        <div className="relative">
          <Search
            size={12}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted dark:text-text-muted"
          />
          <input
            type="text"
            className="w-full bg-neutral-pale dark:bg-surface-base border border-transparent rounded-md pl-8 pr-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-text-muted dark:focus:ring-text-muted transition-all text-text-base dark:text-text-inverse placeholder-text-muted dark:placeholder-text-muted"
            placeholder="Search..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
          />
        </div>
      </div>

      <div className="max-h-[80vh] overflow-y-auto px-1 space-y-0.5 custom-scrollbar">
        <div className="px-3 py-1.5 text-[10px] font-bold text-text-muted dark:text-text-muted uppercase tracking-wider mt-1">
          活动项目
        </div>

        <div className="max-h-[240px] overflow-y-auto px-1 space-y-0.5 custom-scrollbar">
          {activeProjects.map((p) => (
            <button
              key={p.id}
              onClick={() => handleSelectProject(p.id)}
              className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-md transition-colors group ${
                selectedProjectId === p.id
                  ? 'bg-surface-base text-text-base dark:text-text-inverse font-medium'
                  : 'text-text-muted dark:text-text-muted hover:bg-neutral-pale dark:hover:bg-surface-overlay hover:text-text-base dark:hover:text-text-inverse'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                <div
                  className="w-2 h-2 rounded-full shrink-0 shadow-sm"
                  style={{ backgroundColor: p.colorTheme || '#ccc' }}
                />
                <div className="flex flex-col items-start truncate">
                  <span className="truncate">{p.name}</span>
                </div>
              </div>
              {selectedProjectId === p.id && <Check size={12} />}
            </button>
          ))}
        </div>

        {archivedProjects.length > 0 && (
          <>
            <div className="px-3 pt-4 pb-2">
              <div className="border-t border-surface-border" />
            </div>
            <div className="px-3 py-1 text-[10px] font-bold text-text-muted dark:text-text-muted uppercase tracking-wider flex items-center gap-1.5">
              <Archive size={10} className="opacity-60" />
              归档项目
            </div>
            <div className="max-h-[240px] overflow-y-auto px-1 space-y-0.5 custom-scrollbar">
              {archivedProjects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => handleSelectProject(p.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-md transition-colors group opacity-60 hover:opacity-100 ${
                    selectedProjectId === p.id
                      ? 'bg-surface-base text-text-base dark:text-text-inverse font-medium'
                      : 'text-text-muted dark:text-text-muted hover:bg-neutral-pale dark:hover:bg-surface-overlay hover:text-text-base dark:hover:text-text-inverse'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <div
                      className="w-2 h-2 rounded-full shrink-0 shadow-sm opacity-50"
                      style={{ backgroundColor: p.colorTheme || '#ccc' }}
                    />
                    <div className="flex flex-col items-start truncate">
                      <span className="truncate italic">{p.name}</span>
                    </div>
                  </div>
                  {selectedProjectId === p.id && <Check size={12} />}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </Dropdown>
  );
};
