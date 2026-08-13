/**
 * 镜头资产库侧栏（最小原型）
 * 职责：一眼看到项目全部镜头（unit），按住列表项拖入时间线即排期
 * 场景：常驻时间线右侧抽屉，作为 scrollContainer 的兄弟节点
 * 机制 vs 策略：仅消费 assignableUnits 数据源（不自建），拖放机制由 useTimelineAssetDrag 注入
 * 分组：一级=工种顶层大类（业务分类）容器；二级=同 code（镜头号）包成子块
 */
import React, { useMemo, useState } from 'react';
import { Search, Hash, Film, GripVertical, Layers } from 'lucide-react';
import type { User, Project } from '@/shared/types';
import { useCategories } from '@/shared/context/CategoryContext';
import type { AssignableUnit } from './types';
import { ASSET_PANEL_WIDTH } from './constants';

/** 无工种 / 无编码的占位键 */
const NO_KIND_KEY = '__no_kind__';
const NO_CODE_KEY = '__no_code__';

interface AssetLibraryPanelProps {
  units: AssignableUnit[];
  projects: Project[];
  users: User[];
  /** 列表项 mousedown 发起拖放（useTimelineAssetDrag.startDrag） */
  onItemDragStart: (unit: AssignableUnit, e: React.MouseEvent) => void;
}

/** code 子块（二级分组） */
interface CodeGroup {
  code: string;
  units: AssignableUnit[];
  pending: number;
}

/** 业务大类组（一级分组） */
interface KindGroup {
  id: string;
  name: string;
  sort: number;
  total: number;
  pending: number;
  codeGroups: CodeGroup[];
}

export const AssetLibraryPanel: React.FC<AssetLibraryPanelProps> = ({
  units,
  projects,
  users,
  onItemDragStart,
}) => {
  const [search, setSearch] = useState('');
  const { workKindCategories } = useCategories();

  const kindById = useMemo(() => {
    const map = new Map<string, (typeof workKindCategories)[number]>();
    for (const k of workKindCategories) {
      map.set(k.id, k);
    }
    return map;
  }, [workKindCategories]);

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      map.set(p.id, p.name);
    }
    return map;
  }, [projects]);

  const userNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of users) {
      map.set(u.id, u.name);
    }
    return map;
  }, [users]);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) {
      return units;
    }
    return units.filter((u) => {
      const inName = u.name.toLowerCase().includes(s);
      const inCode = u.code.toLowerCase().includes(s);
      return inName || inCode;
    });
  }, [units, search]);

  // 一级=业务大类（工种顶层），二级=code 镜头号
  const groups = useMemo<KindGroup[]>(() => {
    const resolveTop = (workKindId?: string) => {
      if (!workKindId) {
        return { id: NO_KIND_KEY, name: '未分类', sort: Number.MAX_SAFE_INTEGER };
      }
      let cur = kindById.get(workKindId);
      if (!cur) {
        return { id: NO_KIND_KEY, name: '未分类', sort: Number.MAX_SAFE_INTEGER };
      }
      while (cur.parentId) {
        const parent = kindById.get(cur.parentId);
        if (!parent) {
          break;
        }
        cur = parent;
      }
      return { id: cur.id, name: cur.name, sort: cur.sort };
    };

    const kindMap = new Map<string, { name: string; sort: number; units: AssignableUnit[] }>();
    for (const u of filtered) {
      const g = resolveTop(u.workKindId);
      const bucket = kindMap.get(g.id);
      if (bucket) {
        bucket.units.push(u);
      } else {
        kindMap.set(g.id, { name: g.name, sort: g.sort, units: [u] });
      }
    }

    const entries: KindGroup[] = Array.from(kindMap.entries()).map(([id, bucket]) => {
      // 二级：同 code 包成子块
      const codeMap = new Map<string, AssignableUnit[]>();
      for (const u of bucket.units) {
        const ck = u.code || NO_CODE_KEY;
        const arr = codeMap.get(ck);
        if (arr) {
          arr.push(u);
        } else {
          codeMap.set(ck, [u]);
        }
      }
      const codeGroups: CodeGroup[] = Array.from(codeMap.entries())
        .map(([ck, us]) => ({
          code: ck === NO_CODE_KEY ? '无编码' : ck,
          units: us,
          pending: us.filter((u) => u.spanCount === 0).length,
        }))
        .sort((a, b) => a.code.localeCompare(b.code));

      return {
        id,
        name: bucket.name,
        sort: bucket.sort,
        total: bucket.units.length,
        pending: bucket.units.filter((u) => u.spanCount === 0).length,
        codeGroups,
      };
    });

    return entries.sort((a, b) => {
      if (a.id === NO_KIND_KEY) {
        return 1;
      }
      if (b.id === NO_KIND_KEY) {
        return -1;
      }
      if (a.sort !== b.sort) {
        return a.sort - b.sort;
      }
      return a.name.localeCompare(b.name);
    });
  }, [filtered, kindById]);

  const pendingCount = useMemo(() => units.filter((u) => u.spanCount === 0).length, [units]);

  return (
    <div
      className="h-full shrink-0 flex flex-col border-l border-surface-border bg-surface-elevated"
      style={{ width: ASSET_PANEL_WIDTH }}
    >
      {/* 头部 */}
      <div className="px-4 py-3 border-b border-surface-border shrink-0">
        <div className="flex items-center gap-2 mb-2">
          <Film size={16} className="text-text-secondary" />
          <span className="text-sm font-bold text-text-base">镜头库</span>
          <span className="ml-auto text-[11px] text-text-muted">
            {pendingCount} 待排期 / {units.length} 全部
          </span>
        </div>
        <div className="flex items-center gap-2 bg-surface-base rounded-xl px-3 py-2 focus-within:ring-1 focus-within:ring-gray-300">
          <Search size={14} className="text-text-muted shrink-0" />
          <input
            type="text"
            className="flex-1 bg-transparent outline-none text-sm text-text-base placeholder-text-muted"
            placeholder="搜索镜头名称 / 编码..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* 分组列表（可上下滚动） */}
      <div className="flex-1 min-h-0 overflow-y-auto hide-scrollbar p-2 space-y-3">
        {groups.length === 0 && (
          <div className="px-4 py-10 text-center text-xs text-text-muted">没有匹配的镜头</div>
        )}
        {groups.map((group) => (
          <div key={group.id}>
            {/* 一级：业务大类标题 */}
            <div className="flex items-center gap-2 px-1 mb-1.5">
              <Layers size={13} className="text-text-secondary shrink-0" />
              <span className="text-xs font-bold text-text-base truncate">{group.name}</span>
              <span className="ml-auto text-[10px] text-text-muted shrink-0">
                {group.pending > 0 && (
                  <span className="text-amber-600 dark:text-amber-400 mr-1">{group.pending} 待排</span>
                )}
                {group.total}
              </span>
            </div>

            {/* 二级：同 code 包成子块 */}
            <div className="space-y-2">
              {group.codeGroups.map((cg) => (
                <div
                  key={cg.code}
                  className="rounded-xl border border-surface-border overflow-hidden bg-surface-base shadow-sm"
                >
                  {/* code 子块头（镜头号） */}
                  <div className="px-3 py-1.5 bg-surface-elevated border-b border-surface-border flex items-center gap-1.5">
                    <Hash size={12} className="text-text-secondary shrink-0" />
                    <span className="text-xs font-bold text-text-base truncate tracking-wide">{cg.code}</span>
                    <span className="ml-auto text-[10px] text-text-muted shrink-0">
                      {cg.pending > 0 && (
                        <span className="text-amber-600 dark:text-amber-400 mr-1">{cg.pending} 待排</span>
                      )}
                      {cg.units.length}
                    </span>
                  </div>

                  {/* code 子块内：镜头项 */}
                  <div className="divide-y divide-surface-border">
                    {cg.units.map((u) => {
                      let projectName = '';
                      if (u.projectId) {
                        projectName = projectNameById.get(u.projectId) ?? '';
                      }
                      let assigneeName = '';
                      if (u.assigneeId) {
                        assigneeName = userNameById.get(u.assigneeId) ?? '';
                      }
                      return (
                        <div
                          key={u.unitId}
                          onMouseDown={(e) => onItemDragStart(u, e)}
                          className="group flex items-center gap-2 px-3 py-2 hover:bg-surface-elevated cursor-grab active:cursor-grabbing transition-colors select-none"
                        >
                          <GripVertical size={14} className="text-text-muted/40 group-hover:text-text-muted shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-text-base truncate">{u.name}</span>
                              {u.spanCount === 0 ? (
                                <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400">
                                  待排期
                                </span>
                              ) : (
                                <span className="shrink-0 text-[10px] text-text-muted">{u.spanCount} 段</span>
                              )}
                            </div>
                            {(projectName || assigneeName) && (
                              <div className="text-xs text-text-muted truncate">
                                {projectName}
                                {projectName && assigneeName && ' · '}
                                {assigneeName}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
