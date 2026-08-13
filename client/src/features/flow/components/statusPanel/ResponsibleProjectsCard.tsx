/**
 * 参与项目列表卡片
 */
import React from 'react';
import { Target, ArrowRight } from 'lucide-react';
import type { Project } from '@/shared/types';

interface ResponsibleProjectsCardProps {
  activeProjects: Project[];
}

export function ResponsibleProjectsCard({
  activeProjects,
}: ResponsibleProjectsCardProps) {
  return (
    <div className="bg-surface-elevated rounded-3xl p-6 border border-surface-border shadow-sm">
      <h4 className="text-sm font-bold text-text-base mb-4 flex items-center gap-2">
        <Target size={16} className="text-blue-500" /> 参与项目
      </h4>
      <div className="space-y-2">
        {activeProjects.map((p) => (
          <div
            key={p.id}
            className="flex items-center gap-3 p-3 bg-surface-base rounded-xl hover:bg-surface-base transition-colors cursor-pointer group"
          >
            <div
              className="w-1.5 h-8 rounded-full"
              style={{ backgroundColor: p.colorTheme || '#ccc' }}
            ></div>
            <div className="flex-1 min-w-0">
              <div className="font-bold text-text-base text-sm truncate">
                {p.name}
              </div>
              <div className="text-[10px] text-text-muted font-mono">{p.code}</div>
            </div>
            <ArrowRight
              size={14}
              className="text-text-muted group-hover:text-text-secondary transition-colors"
            />
          </div>
        ))}
        {(!activeProjects || activeProjects.length === 0) && (
          <div className="text-xs text-text-muted italic text-center py-4">
            本周暂无活跃项目
          </div>
        )}
      </div>
    </div>
  );
}
