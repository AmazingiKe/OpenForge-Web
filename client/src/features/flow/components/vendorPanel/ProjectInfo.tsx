/**
 * 项目信息展示组件
 */
import React from 'react';
import { Calendar, Flag } from 'lucide-react';
import type { Project, User } from '@/shared/types';

interface ProjectInfoProps {
  project: Project;
  users: User[];
}

export function ProjectInfo({ project, users }: ProjectInfoProps) {
  const renderLeads = (ids: string[] | undefined, label: string) => {
    if (!ids || ids.length === 0) return <span className="text-text-muted text-[12px]">{label}: 未指派</span>;
    return (
      <div className="flex items-center gap-2 flex-wrap text-[12px]">
        <span className="text-text-muted mr-1">{label}:</span>
        {ids.map(id => {
          const u = users.find(user => user.id === id);
          if (!u) return null;
          return (
            <div key={id} className="flex items-center gap-1.5 bg-surface-base rounded-full pr-3 pl-1 py-0.5 border border-surface-border">
              {u.avatar ? (
                <img src={u.avatar} className="w-5 h-5 rounded-full object-cover" alt={u.name} />
              ) : (
                <div className="w-5 h-5 rounded-full bg-neutral-light flex items-center justify-center text-[8px] font-bold text-text-muted">
                  {u.name?.slice(0, 1).toUpperCase() || '?'}
                </div>
              )}
              <span className="font-medium text-text-secondary whitespace-nowrap">{u.name}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="px-8 py-4 bg-surface-base/50 border-b border-surface-border shrink-0">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-text-muted">
        <div className="flex items-center gap-1.5">
          <Calendar size={14} className="text-text-muted" />
          <span>立项: {project.createdAt || '-'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Flag size={14} className="text-text-muted" />
          <span>交付: {project.deliveryDate || '未定'}</span>
        </div>
        <div className="w-px h-3 bg-neutral-pale hidden sm:block"></div>
        <div className="flex items-center">{renderLeads(project.pmLeadIds, "PM")}</div>
        <div className="flex items-center">{renderLeads(project.pdLeadIds, "PD")}</div>
      </div>
    </div>
  );
}
