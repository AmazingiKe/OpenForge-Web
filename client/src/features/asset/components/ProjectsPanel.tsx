import { useMemo, useState, useEffect, useCallback } from 'react';
import { Search, FolderKanban, ChevronRight, Boxes, Loader2, RefreshCw } from 'lucide-react';
import type { AssetCategory, AssetProject, AssetTagGroup, ForgeAssetItem } from '@/shared/types/asset';
import { ASSET_CATEGORIES, ASSET_CATEGORY_LABELS } from '@/shared/constants/asset';
import api from '@/shared/api/client';
import { groupAssets } from '../groupAssets';
import { AssetCard, AssetDetailPanel } from './LibraryPanel';
import { ColorClasses } from '../tokens';

// 项目色条：与 KidooPanel 同一套哈希取色思路
const PROJECT_COLORS = [
  '#0ea5e9', '#8b5cf6', '#10b981', '#f59e0b',
  '#ef4444', '#ec4899', '#06b6d4', '#84cc16',
];

function hashColor(str: string): string {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return PROJECT_COLORS[h % PROJECT_COLORS.length];
}

// ─── ProjectsPanel（按项目浏览资产） ─────────────────────────────────────────

export default function ProjectsPanel() {
  const [projects, setProjects] = useState<AssetProject[]>([]);
  const [assets, setAssets] = useState<ForgeAssetItem[]>([]);
  const [tagGroups, setTagGroups] = useState<AssetTagGroup[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [assetsLoading, setAssetsLoading] = useState(false);

  const [selectedProjectCode, setSelectedProjectCode] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<AssetCategory | null>(null);
  const [search, setSearch] = useState('');
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);

  // 每次进入现拉项目列表 + 标签组，不做缓存
  const loadProjects = useCallback(async () => {
    setProjectsLoading(true);
    try {
      const [projectList, groups] = await Promise.all([
        api.asset.getProjects(),
        api.asset.getTagGroups(),
      ]);
      setProjects(projectList);
      setTagGroups(groups);
    } catch {
      setProjects([]);
      setTagGroups([]);
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  // 选中项目后拉该项目资产（服务端过滤）
  useEffect(() => {
    if (!selectedProjectCode) {
      setAssets([]);
      return;
    }
    let cancelled = false;
    setAssetsLoading(true);
    api.asset.getAssets({ projectCode: selectedProjectCode })
      .then(list => {
        if (!cancelled) {
          setAssets(list);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAssets([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAssetsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedProjectCode]);

  const selectedProject = useMemo(() => {
    const found = projects.find(p => p.code === selectedProjectCode);
    if (found) {
      return found;
    }
    return null;
  }, [projects, selectedProjectCode]);

  // 项目内过滤：category ∩ search，然后聚合成组
  const filteredGroups = useMemo(() => {
    const filtered = assets.filter(asset => {
      if (activeCategory !== null && asset.category !== activeCategory) {
        return false;
      }
      if (search) {
        if (!asset.name.toLowerCase().includes(search.toLowerCase())) {
          return false;
        }
      }
      return true;
    });
    return groupAssets(filtered);
  }, [assets, activeCategory, search]);

  const selectedGroup = useMemo(() => {
    const found = filteredGroups.find(g => g.key === selectedGroupKey);
    if (found) {
      return found;
    }
    return null;
  }, [filteredGroups, selectedGroupKey]);

  const handleSelectProject = useCallback((code: string) => {
    setSelectedProjectCode(code);
    setSelectedGroupKey(null);
    setActiveCategory(null);
    setSearch('');
  }, []);

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* ── 左侧：项目列表 ── */}
      <div className={`w-52 shrink-0 ${ColorClasses.bgSecondary} border-r ${ColorClasses.borderDefault} flex flex-col overflow-hidden`}>
        <div className="flex items-center justify-between px-3 py-3 border-b border-[#242528]">
          <div className="text-[9px] font-bold text-gray-500 uppercase tracking-widest">来源项目</div>
          <button
            onClick={loadProjects}
            disabled={projectsLoading}
            className="text-gray-600 hover:text-gray-300 transition-colors disabled:opacity-50"
            title="刷新项目列表"
          >
            <RefreshCw className={`w-3 h-3 ${projectsLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {projectsLoading && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-4 h-4 animate-spin text-gray-600" />
            </div>
          )}
          {projects.map(proj => {
            const color = hashColor(proj.code);
            const isActive = selectedProjectCode === proj.code;
            return (
              <div
                key={proj.id}
                onClick={() => handleSelectProject(proj.code)}
                className={`flex items-center gap-2 px-3 py-2.5 cursor-pointer transition-all text-xs border-l-2 ${
                  isActive
                    ? 'bg-[#1a1b1e] text-white'
                    : 'border-transparent text-gray-400 hover:bg-[#1e1f22] hover:text-gray-200'
                }`}
                style={{ borderLeftColor: isActive ? color : 'transparent' }}
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />

                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium">{proj.name}</div>
                  <div className="text-[9px] font-mono mt-0.5" style={{ color }}>
                    {proj.code}
                  </div>
                </div>

                <span className="text-[9px] font-mono text-gray-600 shrink-0">
                  {proj.assetCount}
                </span>

                {isActive && <ChevronRight className="w-3 h-3 shrink-0" style={{ color }} />}
              </div>
            );
          })}
          {!projectsLoading && projects.length === 0 && (
            <div className="px-3 py-6 text-center text-[10px] text-gray-600">
              暂无项目，先在资产库执行扫描入库
            </div>
          )}
        </div>
      </div>

      {/* ── 中间：项目资产网格 ── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* topbar */}
        <div className={`flex items-center gap-3 px-4 py-2.5 border-b ${ColorClasses.borderDefault} ${ColorClasses.bgCard} shrink-0`}>
          {selectedProject ? (
            <>
              <FolderKanban className="w-4 h-4 text-gray-500 shrink-0" />
              <span className="text-xs font-bold text-white">{selectedProject.name}</span>
              <span className="text-[10px] text-gray-600">
                <span className="text-gray-400 font-mono">{filteredGroups.length}</span> 资产
              </span>
              {selectedProject.lastScannedAt && (
                <span className="text-[9px] text-gray-700 font-mono">
                  上次扫描 {selectedProject.lastScannedAt}
                </span>
              )}

              <div className="flex-1" />

              {/* 分类快速筛选 */}
              <div className={`flex items-center border ${ColorClasses.borderDefault} rounded overflow-hidden`}>
                <button
                  onClick={() => setActiveCategory(null)}
                  className={`px-2.5 py-1.5 text-[10px] transition-colors ${
                    activeCategory === null ? 'bg-[#0ea5e9]/15 text-[#0ea5e9]' : 'text-gray-500 hover:text-gray-300'
                  }`}
                >
                  全部
                </button>
                {ASSET_CATEGORIES.map(cat => (
                  <button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    className={`px-2.5 py-1.5 text-[10px] transition-colors ${
                      activeCategory === cat ? 'bg-[#0ea5e9]/15 text-[#0ea5e9]' : 'text-gray-500 hover:text-gray-300'
                    }`}
                  >
                    {ASSET_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>

              {/* 搜索 */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-600" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="搜索资产"
                  className={`${ColorClasses.bgHover} border ${ColorClasses.borderLight} rounded pl-8 pr-3 py-1.5 text-[10px] text-white outline-none w-40 placeholder:text-gray-600 focus:border-[#0ea5e9]/50 transition-colors`}
                />
              </div>
            </>
          ) : (
            <span className="text-[10px] text-gray-600">← 选择左侧项目以浏览其资产</span>
          )}
        </div>

        {/* 网格内容区 */}
        <div className="flex-1 overflow-y-auto p-4">
          {/* 空态：未选项目 */}
          {!selectedProjectCode && (
            <div className="flex flex-col items-center justify-center h-full text-center text-gray-600 gap-3">
              <FolderKanban className="w-12 h-12 stroke-1 text-gray-700" />
              <p className="text-sm font-medium text-gray-500">选择项目</p>
              <p className="text-[11px] max-w-xs leading-relaxed">
                从左侧选择一个来源项目，即可浏览该项目扫描入库的全部资产。
              </p>
            </div>
          )}

          {/* 加载中 */}
          {assetsLoading && (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-5 h-5 animate-spin text-gray-600" />
            </div>
          )}

          {/* 空态：无匹配 */}
          {!assetsLoading && selectedProjectCode && filteredGroups.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center text-gray-600 gap-3">
              <Boxes className="w-12 h-12 stroke-1 text-gray-700" />
              <p className="text-[11px]">该项目下无匹配资产</p>
            </div>
          )}

          {!assetsLoading && filteredGroups.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
              {filteredGroups.map(group => (
                <AssetCard
                  key={group.key}
                  group={group}
                  selected={selectedGroupKey === group.key}
                  onSelect={g => setSelectedGroupKey(g.key)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── 右侧：资产详情（key 换组即重置变体选中态） ── */}
      {selectedGroup && (
        <AssetDetailPanel
          key={selectedGroup.key}
          group={selectedGroup}
          tagGroups={tagGroups}
          onClose={() => setSelectedGroupKey(null)}
        />
      )}
    </div>
  );
}
