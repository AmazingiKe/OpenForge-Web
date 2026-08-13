/**
 * TagPool
 * 职责：左侧标签池（按 Phase 分组：创意/前期/拍摄/后期/自定义）
 * 场景：可拖拽到甘特创建任务
 * 可替换性：拖拽源解耦为 native dragstart，不绑死 React DnD
 */
import { useMemo, useState, type DragEvent } from 'react';
import { Search } from 'lucide-react';
import { useAdFlow } from '../AdFlowProvider';
import {
  ADFLOW_DEFAULT_PROJECT_TYPE,
  ADFLOW_UNGROUPED_CODE,
  buildPhaseConfig,
  codeLabel,
  orderGroupKeys,
} from '../constants';
import type { AdFlowPhase, AdFlowTag } from '@/shared/types/adflow';

interface TagPoolProps {
  onOpenTagManager: () => void;
}

// 按 projectType 过滤系统标签（含 'common'）+ 自定义标签
function selectVisibleTags(tags: AdFlowTag[], projectType: string): AdFlowTag[] {
  const system = tags.filter(
    (t) => t.isSystem && (t.projectType === projectType || t.projectType === 'common'),
  );
  // 容错：另一类型的系统标签并入末尾
  const fallback = tags.filter(
    (t) => t.isSystem && !system.some((s) => s.id === t.id),
  );
  const customs = tags.filter((t) => !t.isSystem);
  return [...system, ...fallback, ...customs];
}

export function TagPool({ onOpenTagManager }: TagPoolProps) {
  const { currentProject, tags } = useAdFlow();
  const [query, setQuery] = useState('');

  const projectType = currentProject?.projectType ?? ADFLOW_DEFAULT_PROJECT_TYPE;
  const colorTheme = currentProject?.colorTheme ?? 'gray';

  const phaseConfig = useMemo(
    () => buildPhaseConfig(colorTheme, projectType),
    [colorTheme, projectType],
  );

  // 按 code 分组（搜索时跨组平铺过滤）
  const groupedByCode = useMemo(() => {
    const visible = selectVisibleTags(tags, projectType);
    const q = query.trim().toLowerCase();
    const filtered = q
      ? visible.filter((t) => t.name.toLowerCase().includes(q))
      : visible;
    const map = new Map<string, AdFlowTag[]>();
    filtered.forEach((t) => {
      const key = t.code || ADFLOW_UNGROUPED_CODE;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    });
    return map;
  }, [tags, projectType, query]);

  const orderedKeys = useMemo(
    () => orderGroupKeys(Array.from(groupedByCode.keys())),
    [groupedByCode],
  );

  const handleDragStart = (e: DragEvent, tagId: string) => {
    e.dataTransfer.setData('application/x-adflow-tag', tagId);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const hasAny = orderedKeys.length > 0;

  return (
    <aside className="w-[162px] bg-white border-r border-slate-200 flex-shrink-0 flex flex-col">
      <div className="px-3 py-2 border-b border-slate-100 bg-slate-50 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500 uppercase">环节标签</span>
          <button
            type="button"
            onClick={onOpenTagManager}
            className="text-slate-500 hover:text-slate-700"
            title="管理标签"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>
        <div className="relative">
          <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索标签…"
            className="w-full bg-white border border-slate-200 rounded-md pl-6 pr-2 py-1 text-[11px] text-slate-600 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-300"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-2 space-y-3">
        {!hasAny ? (
          <div className="text-xs text-slate-400 text-center py-6">暂无标签</div>
        ) : null}

        {orderedKeys.map((key) => {
          const groupTags = groupedByCode.get(key) ?? [];
          if (groupTags.length === 0) return null;
          // 系统 code(=phase) 取环节色；自定义 / 未分组回退 custom 色板 → 同样随项目主题色走
          const cfg = phaseConfig[key as AdFlowPhase] ?? phaseConfig.custom;
          const groupColor = cfg.color;
          const groupBg = cfg.lightColor;
          const groupTextColor = cfg.darkColor;

          return (
            <div key={key}>
              {/* 分组头：code 翻中文 */}
              <div
                className="flex items-center gap-2 px-2 py-1 rounded mb-1"
                style={{ background: groupBg }}
              >
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ background: groupColor }}
                />
                <span
                  className="text-xs font-semibold"
                  style={{ color: groupTextColor }}
                >
                  {codeLabel(key, projectType)}
                </span>
              </div>

              {/* 标签列表 */}
              <div className="space-y-0.5">
                {groupTags.map((tag) => {
                  // 标签色按各自 phase 取，自定义有 tag.color 优先
                  const tagPhaseColor = phaseConfig[(tag.phase ?? 'custom') as AdFlowPhase]?.color;
                  const borderColor = tag.color || tagPhaseColor || groupColor;
                  return (
                    <div
                      key={tag.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, tag.id)}
                      className="task-item p-1.5 rounded transition-all flex items-center gap-2 cursor-grab select-none hover:bg-slate-100"
                      style={{
                        borderLeft: `2px solid ${borderColor}`,
                        background: 'rgba(0,0,0,0.03)',
                      }}
                      title={tag.name}
                    >
                      <span className="text-sm">{tag.icon || '🏷️'}</span>
                      <span className="text-xs font-medium text-slate-700 truncate">
                        {tag.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
