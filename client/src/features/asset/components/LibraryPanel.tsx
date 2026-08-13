import { useMemo, useState, useEffect, useCallback } from 'react';
import {
  Search, LayoutGrid, List, X, Copy, Check, Boxes, ImageOff, Loader2, RefreshCw,
  Gem, Palette, Trees, Wrench, FolderSearch, Tag,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AssetCategory, AssetTagGroup, AssetTagItem, ForgeAssetItem } from '@/shared/types/asset';
import { ASSET_CATEGORIES, ASSET_CATEGORY_LABELS, ASSET_STEP_LABELS } from '@/shared/constants/asset';
import api from '@/shared/api/client';
import { copyText } from '@/shared/utils/clipboard';
import { groupAssets, type ForgeAssetGroup } from '../groupAssets';
import ScanDialog from './ScanDialog';
import { ColorClasses } from '../tokens';

// ─── 图标映射（标签组存 lucide 图标名字符串） ────────────────────────────────

const TAG_GROUP_ICONS: Record<string, LucideIcon> = {
  Gem,
  Palette,
  Trees,
  Wrench,
};

function stepLabel(step: string): string {
  const label = ASSET_STEP_LABELS[step];
  if (label) {
    return label;
  }
  return step;
}

// ─── CopyButton ──────────────────────────────────────────────────────────────

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    copyText(text).then(ok => {
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    });
  }, [text]);

  return (
    <button
      onClick={handleCopy}
      className="shrink-0 text-gray-600 hover:text-gray-300 transition-colors"
      title="复制路径"
    >
      {copied ? <Check className="w-3 h-3 text-[#10b981]" /> : <Copy className="w-3 h-3" />}
    </button>
  );
}

// ─── 缩略图（懒加载 + 加载失败/无图占位） ───────────────────────────────────

function AssetThumbnail({ src, alt }: { src: string | null; alt: string }) {
  const [errored, setErrored] = useState(false);

  if (!src || errored) {
    return (
      <div className="absolute inset-0 flex items-center justify-center text-gray-700">
        <ImageOff className="w-8 h-8 stroke-1" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setErrored(true)}
      className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
    />
  );
}

// ─── 资产卡片（一张卡 = 一个资产，环节是卡内变体）—— 两面板共用 ─────────────

export function AssetCard({
  group, selected, onSelect,
}: {
  group: ForgeAssetGroup; selected: boolean; onSelect: (g: ForgeAssetGroup) => void;
}) {
  return (
    <div
      onClick={() => onSelect(group)}
      className={`${ColorClasses.bgCard} border rounded-lg overflow-hidden cursor-pointer transition-all group ${
        selected
          ? 'border-[#0ea5e9] shadow-lg shadow-[#0ea5e9]/15'
          : `${ColorClasses.borderDefault} hover:border-[#3a3a3a]`
      }`}
    >
      {/* 预览区 */}
      <div className="aspect-square relative overflow-hidden bg-[#0d0e10]">
        <AssetThumbnail src={group.thumbnail} alt={group.name} />

        {/* 环节 badge 组（右下角，一个环节一枚） */}
        <div className="absolute bottom-1.5 right-1.5 flex gap-1">
          {group.items.map(item => (
            <span
              key={item.id}
              className="text-[8px] font-mono uppercase px-1.5 py-0.5 rounded border text-[#0ea5e9] bg-black/50 border-[#0ea5e9]/25"
            >
              {item.pipelineStep}
            </span>
          ))}
        </div>
      </div>

      {/* 信息区 */}
      <div className="p-2.5">
        <div className="font-bold text-xs text-white truncate group-hover:text-[#0ea5e9] transition-colors">
          {group.name}
        </div>
        <div className="flex items-center justify-between mt-1">
          <span className="text-[9px] text-gray-500">{ASSET_CATEGORY_LABELS[group.category]}</span>
          <span className="text-[9px] text-gray-600 font-mono">{group.projectCode}</span>
        </div>
      </div>
    </div>
  );
}

// ─── 左侧筛选栏 ──────────────────────────────────────────────────────────────

function FilterSidebar({
  totalCount, categoryCounts, activeCategory, onSelectCategory,
  tagGroups, activeTagIds, onToggleTag,
}: {
  totalCount: number;
  categoryCounts: Record<string, number>;
  activeCategory: AssetCategory | null;
  onSelectCategory: (c: AssetCategory | null) => void;
  tagGroups: AssetTagGroup[];
  activeTagIds: Set<string>;
  onToggleTag: (tagId: string) => void;
}) {
  return (
    <div className={`w-52 shrink-0 ${ColorClasses.bgSecondary} border-r ${ColorClasses.borderDefault} flex flex-col overflow-hidden`}>
      <div className="flex-1 overflow-y-auto py-3">
        {/* 分类段 */}
        <div className="px-3 mb-1">
          <div className="text-[9px] font-bold text-gray-500 uppercase tracking-widest px-1 py-1.5">分类</div>
        </div>

        <div className="px-3 space-y-0.5">
          <button
            onClick={() => onSelectCategory(null)}
            className={`flex items-center justify-between w-full px-2.5 py-1.5 rounded text-xs transition-all ${
              activeCategory === null
                ? 'bg-[#0ea5e9]/12 text-[#0ea5e9] font-medium'
                : 'text-gray-400 hover:bg-[#1e1f22] hover:text-gray-200'
            }`}
          >
            <span>全部</span>
            <span className="text-[9px] font-mono text-gray-600">{totalCount}</span>
          </button>

          {ASSET_CATEGORIES.map(cat => (
            <button
              key={cat}
              onClick={() => onSelectCategory(cat)}
              className={`flex items-center justify-between w-full px-2.5 py-1.5 rounded text-xs transition-all ${
                activeCategory === cat
                  ? 'bg-[#0ea5e9]/12 text-[#0ea5e9] font-medium'
                  : 'text-gray-400 hover:bg-[#1e1f22] hover:text-gray-200'
              }`}
            >
              <span>{ASSET_CATEGORY_LABELS[cat]}</span>
              <span className="text-[9px] font-mono text-gray-600">{categoryCounts[cat] ?? 0}</span>
            </button>
          ))}
        </div>

        <div className="mx-4 my-3 h-px bg-[#242528]" />

        {/* 标签段（组 → 标签 两级） */}
        {tagGroups.map(group => {
          const GroupIcon = TAG_GROUP_ICONS[group.icon] ?? Tag;
          return (
            <div key={group.id} className="px-3 mb-3">
              <div className="flex items-center gap-1.5 px-1 py-1.5">
                <GroupIcon className="w-3 h-3 text-gray-600" />
                <span className="text-[9px] font-bold text-gray-500 uppercase tracking-widest">{group.name}</span>
              </div>
              {group.tags.length === 0 && (
                <div className="px-1 text-[9px] text-gray-700">暂无标签</div>
              )}
              <div className="flex flex-wrap gap-1.5 px-1">
                {group.tags.map((tag: AssetTagItem) => {
                  const active = activeTagIds.has(tag.id);
                  return (
                    <button
                      key={tag.id}
                      onClick={() => onToggleTag(tag.id)}
                      className={`flex items-center gap-1 text-[10px] px-2 py-1 rounded-full border transition-all ${
                        active
                          ? 'border-[#0ea5e9]/60 bg-[#0ea5e9]/12 text-[#0ea5e9]'
                          : `${ColorClasses.borderDefault} text-gray-500 hover:text-gray-300 hover:border-[#3a3a3a]`
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: tag.color ?? '#71717a' }}
                      />
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── 右侧详情栏（含环节变体切换）—— 两面板共用 ──────────────────────────────

export function AssetDetailPanel({
  group, tagGroups, onClose,
}: {
  group: ForgeAssetGroup; tagGroups: AssetTagGroup[]; onClose: () => void;
}) {
  // 默认选中缩略图来源的那个变体（有 ldv 优先 ldv）
  const [activeItemId, setActiveItemId] = useState<string>(() => {
    const withThumb = group.items.find(i => i.thumbnail === group.thumbnail && i.thumbnail);
    if (withThumb) {
      return withThumb.id;
    }
    return group.items[0].id;
  });

  let activeItem: ForgeAssetItem = group.items[0];
  const found = group.items.find(i => i.id === activeItemId);
  if (found) {
    activeItem = found;
  }

  const assetTags: AssetTagItem[] = [];
  for (const tagGroup of tagGroups) {
    for (const tag of tagGroup.tags) {
      if (activeItem.tagIds.includes(tag.id)) {
        assetTags.push(tag);
      }
    }
  }

  return (
    <div className={`w-72 shrink-0 ${ColorClasses.bgCard} border-l ${ColorClasses.borderDefault} flex flex-col overflow-hidden`}>
      {/* header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#242528]">
        <span className="text-xs font-bold text-white truncate">{group.name}</span>
        <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors ml-2 shrink-0">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 大预览（跟随变体切换） */}
        <div className="aspect-square rounded border border-[#2a2a2e] overflow-hidden bg-[#0d0e10] relative group">
          <AssetThumbnail src={activeItem.thumbnail ?? group.thumbnail} alt={group.name} />
        </div>

        {/* 环节变体切换 */}
        <div className="space-y-1.5">
          <span className="text-gray-600 uppercase tracking-wider text-[9px]">环节变体</span>
          <div className="flex flex-wrap gap-1.5">
            {group.items.map(item => {
              const active = item.id === activeItem.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveItemId(item.id)}
                  className={`text-[10px] px-2.5 py-1.5 rounded border transition-all font-mono uppercase ${
                    active
                      ? 'border-[#0ea5e9]/60 bg-[#0ea5e9]/12 text-[#0ea5e9]'
                      : `${ColorClasses.borderDefault} text-gray-500 hover:text-gray-300 hover:border-[#3a3a3a]`
                  }`}
                >
                  {item.pipelineStep}/{item.stepDetail}
                  {item.version && <span className="ml-1.5 text-[8px] opacity-70">{item.version}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* 标签 */}
        {assetTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {assetTags.map(tag => (
              <span
                key={tag.id}
                className="flex items-center gap-1 text-[9px] bg-[#1e1f22] text-gray-300 border border-[#2e2f33] px-2 py-1 rounded-full"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: tag.color ?? '#71717a' }}
                />
                {tag.name}
              </span>
            ))}
          </div>
        )}

        {/* 元数据（当前变体） */}
        <div className="space-y-2 text-[10px] border-t border-[#242528] pt-3">
          {([
            ['分类',     ASSET_CATEGORY_LABELS[group.category]],
            ['环节',     `${stepLabel(activeItem.pipelineStep)} (${activeItem.pipelineStep}/${activeItem.stepDetail})`],
            ['版本',     activeItem.version || '—'],
            ['发布时间', activeItem.publishedAt || '—'],
            ['来源项目', group.projectCode],
            ['格式',     activeItem.formats.join(' / ') || '—'],
          ] as [string, string][]).map(([label, val]) => (
            <div key={label} className="flex justify-between">
              <span className="text-gray-500">{label}</span>
              <span className="text-gray-400 font-mono truncate ml-2">{val}</span>
            </div>
          ))}
        </div>

        {/* 成品路径（当前变体） */}
        <div className="space-y-1 text-[10px] border-t border-[#242528] pt-3">
          <span className="text-gray-600 uppercase tracking-wider text-[9px]">成品路径</span>
          <div className="flex items-center gap-2 bg-[#0d0e10] rounded px-2 py-1.5">
            <span className="text-gray-500 font-mono truncate flex-1 text-[9px]">
              {activeItem.latestDir}
            </span>
            <CopyButton text={activeItem.latestDir} />
          </div>
        </div>
      </div>

      {/* 主动作：复制当前变体路径 */}
      <div className="p-4 border-t border-[#242528]">
        <CopyPathButton path={activeItem.latestDir} />
      </div>
    </div>
  );
}

function CopyPathButton({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    copyText(path).then(ok => {
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    });
  }, [path]);

  return (
    <button
      onClick={handleCopy}
      className={`w-full flex items-center justify-center gap-2 font-extrabold text-[11px] tracking-widest px-4 py-2.5 rounded-lg uppercase transition-all ${
        copied
          ? 'bg-[#10b981] text-black'
          : 'bg-[#0ea5e9] hover:bg-[#2faaff] text-black'
      }`}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? '已复制' : '复制路径导入'}
    </button>
  );
}

// ─── LibraryPanel（主组件） ─────────────────────────────────────────────────

type ViewMode = 'grid' | 'list';

export default function LibraryPanel() {
  const [assets, setAssets] = useState<ForgeAssetItem[]>([]);
  const [tagGroups, setTagGroups] = useState<AssetTagGroup[]>([]);
  const [loading, setLoading] = useState(false);

  const [activeCategory, setActiveCategory] = useState<AssetCategory | null>(null);
  const [activeTagIds, setActiveTagIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [scanDialogOpen, setScanDialogOpen] = useState(false);

  // 每次进入现拉，不做缓存
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [assetList, groups] = await Promise.all([
        api.asset.getAssets(),
        api.asset.getTagGroups(),
      ]);
      setAssets(assetList);
      setTagGroups(groups);
    } catch {
      setAssets([]);
      setTagGroups([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleTag = useCallback((tagId: string) => {
    setActiveTagIds(prev => {
      const next = new Set(prev);
      if (next.has(tagId)) {
        next.delete(tagId);
      } else {
        next.add(tagId);
      }
      return next;
    });
  }, []);

  // 过滤：category ∩ tags(全部命中) ∩ search，然后聚合成组
  const filteredGroups = useMemo(() => {
    const filtered = assets.filter(asset => {
      if (activeCategory !== null && asset.category !== activeCategory) {
        return false;
      }
      for (const tagId of activeTagIds) {
        if (!asset.tagIds.includes(tagId)) {
          return false;
        }
      }
      if (search) {
        const q = search.toLowerCase();
        const hitName = asset.name.toLowerCase().includes(q);
        const hitProject = asset.projectCode.toLowerCase().includes(q);
        if (!hitName && !hitProject) {
          return false;
        }
      }
      return true;
    });
    return groupAssets(filtered);
  }, [assets, activeCategory, activeTagIds, search]);

  const allGroups = useMemo(() => groupAssets(assets), [assets]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const group of allGroups) {
      counts[group.category] = (counts[group.category] ?? 0) + 1;
    }
    return counts;
  }, [allGroups]);

  const selectedGroup = useMemo(() => {
    const found = filteredGroups.find(g => g.key === selectedGroupKey);
    if (found) {
      return found;
    }
    return null;
  }, [filteredGroups, selectedGroupKey]);

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* ── 左侧：分类 + 标签筛选 ── */}
      <FilterSidebar
        totalCount={allGroups.length}
        categoryCounts={categoryCounts}
        activeCategory={activeCategory}
        onSelectCategory={setActiveCategory}
        tagGroups={tagGroups}
        activeTagIds={activeTagIds}
        onToggleTag={handleToggleTag}
      />

      {/* ── 中间：资产网格 ── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* topbar */}
        <div className={`flex items-center gap-3 px-4 py-2.5 border-b ${ColorClasses.borderDefault} ${ColorClasses.bgCard} shrink-0`}>
          <Boxes className="w-4 h-4 text-gray-500 shrink-0" />
          <span className="text-xs font-bold text-white">资产库</span>
          <span className="text-[10px] text-gray-600">
            <span className="text-gray-400 font-mono">{filteredGroups.length}</span> 资产
          </span>

          <div className="flex-1" />

          {/* 刷新 */}
          <button
            onClick={loadData}
            disabled={loading}
            className={`p-1.5 rounded border ${ColorClasses.borderDefault} text-gray-500 hover:text-gray-300 transition-colors disabled:opacity-50`}
            title="刷新"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {/* 搜索 */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-600" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="搜索资产 / 项目号"
              className={`${ColorClasses.bgHover} border ${ColorClasses.borderLight} rounded pl-8 pr-3 py-1.5 text-[10px] text-white outline-none w-44 placeholder:text-gray-600 focus:border-[#0ea5e9]/50 transition-colors`}
            />
          </div>

          {/* 视图切换（列表模式暂未实现，按钮占位禁用） */}
          <div className={`flex items-center border ${ColorClasses.borderDefault} rounded overflow-hidden`}>
            <button
              onClick={() => setViewMode('grid')}
              className={`px-2 py-1.5 transition-colors ${viewMode === 'grid' ? 'bg-[#0ea5e9]/15 text-[#0ea5e9]' : 'text-gray-500 hover:text-gray-300'}`}
              title="网格视图"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              disabled
              className="px-2 py-1.5 text-gray-700 cursor-not-allowed"
              title="列表视图（待实现）"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 扫描导入 */}
          <button
            onClick={() => setScanDialogOpen(true)}
            className={`flex items-center gap-1.5 text-[10px] px-3 py-1.5 rounded border ${ColorClasses.borderDefault} text-gray-400 hover:text-[#0ea5e9] hover:border-[#0ea5e9]/40 transition-colors`}
            title="管理扫描路径并执行扫描"
          >
            <FolderSearch className="w-3.5 h-3.5" />
            扫描导入
          </button>
        </div>

        {/* 网格内容区 */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading && (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-5 h-5 animate-spin text-gray-600" />
            </div>
          )}

          {!loading && filteredGroups.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center text-gray-600 gap-3">
              <Boxes className="w-12 h-12 stroke-1 text-gray-700" />
              <p className="text-sm font-medium text-gray-500">无匹配资产</p>
              <p className="text-[11px] max-w-xs leading-relaxed">
                调整左侧分类 / 标签筛选，或修改搜索关键词。
              </p>
            </div>
          )}

          {!loading && filteredGroups.length > 0 && (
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

      {/* ── 扫描导入对话框 ── */}
      {scanDialogOpen && (
        <ScanDialog
          onClose={() => setScanDialogOpen(false)}
          onScanned={loadData}
        />
      )}
    </div>
  );
}
