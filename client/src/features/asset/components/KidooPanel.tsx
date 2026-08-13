import '@vidstack/react/player/styles/default/theme.css';
import '@vidstack/react/player/styles/default/layouts/video.css';
import { useState, useEffect, useRef, useCallback, type DependencyList } from 'react';
import {
  Film, Search, Loader2, ImageOff, ChevronRight, Clapperboard,
  LayoutGrid, List, X, Copy, Check, ChevronDown, ChevronUp, Play,
} from 'lucide-react';
import { MediaPlayer, MediaProvider } from '@vidstack/react';
import { DefaultVideoLayout, defaultLayoutIcons } from '@vidstack/react/player/layouts/default';
import type { KidooProject, KidooShot } from '@/shared/types';
import api from '@/shared/api/client';
import { copyText } from '@/shared/utils/clipboard';
import { ColorClasses } from '../tokens';

// ─── 类型 ────────────────────────────────────────────────────────────────────
// KidooProject / KidooShot 已收敛至 shared/types，此处仅保留面板私有的预览类型

interface PreviewAsset {
  nas: string;
  web: string;
}

interface ShotPreview {
  version: string;
  process: string;
  task: string;
  thumbnail: PreviewAsset | null;
  video: PreviewAsset | null;
}

type ViewMode = 'grid' | 'list';

// ─── 工具函数 ────────────────────────────────────────────────────────────────

// 根据字符串哈希生成固定色（项目色条）
const PROJECT_COLORS = [
  '#0ea5e9', '#8b5cf6', '#10b981', '#f59e0b',
  '#ef4444', '#ec4899', '#06b6d4', '#84cc16',
];

function hashColor(str: string): string {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return PROJECT_COLORS[h % PROJECT_COLORS.length];
}

// process → badge 色
const PROCESS_COLORS: Record<string, string> = {
  comp:     'text-[#0ea5e9] bg-[#0ea5e9]/10 border-[#0ea5e9]/20',
  lighting: 'text-[#f59e0b] bg-[#f59e0b]/10 border-[#f59e0b]/20',
  anim:     'text-[#10b981] bg-[#10b981]/10 border-[#10b981]/20',
  fx:       'text-[#ef4444] bg-[#ef4444]/10 border-[#ef4444]/20',
  layout:   'text-[#8b5cf6] bg-[#8b5cf6]/10 border-[#8b5cf6]/20',
  render:   'text-[#ec4899] bg-[#ec4899]/10 border-[#ec4899]/20',
};

function processClass(process: string): string {
  const key = process.toLowerCase();
  return PROCESS_COLORS[key] ?? 'text-gray-400 bg-gray-400/10 border-gray-400/20';
}

// ─── useFetch ────────────────────────────────────────────────────────────────

function useFetch<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!url) { setData(null); return; }
    setLoading(true);
    setData(null);
    setError(null);
    const ctrl = new AbortController();
    fetch(url, { signal: ctrl.signal })
      .then(r => { if (!r.ok) throw new Error(`${r.status}`); return r.json() as Promise<T>; })
      .then(setData)
      .catch(e => { if (e.name !== 'AbortError') setError(String(e.message)); })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [url]);

  return { data, loading, error };
}

// ─── useAsync ────────────────────────────────────────────────────────────────
// 包裹 thunk 的加载态：Kidoo 端点收敛进 api.kidoo 后，projects/shots 改走此 hook
// （preview 仍按 URL 走 useFetch，不在本次收敛范围）
function useAsync<T>(thunk: (() => Promise<T>) | null, deps: DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!thunk) { setData(null); return; }
    let cancelled = false;
    setLoading(true);
    setData(null);
    thunk()
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => { if (!cancelled) setData(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, loading };
}

// ─── ProcessBadge ────────────────────────────────────────────────────────────

function ProcessBadge({ process }: { process: string }) {
  return (
    <span className={`text-[8px] font-mono uppercase px-1.5 py-0.5 rounded border ${processClass(process)}`}>
      {process}
    </span>
  );
}

// ─── ShotCard（网格模式）────────────────────────────────────────────────────

function ShotCard({
  shot, selected, onSelect,
}: {
  shot: KidooShot; selected: boolean; onSelect: (s: KidooShot) => void;
}) {
  const [preview, setPreview] = useState<ShotPreview | null>(null);
  const [thumbErr, setThumbErr] = useState(false);
  const fetched = useRef(false);

  useEffect(() => {
    if (fetched.current) return;
    fetched.current = true;
    fetch(`/api/v1/kidoo/shots/${shot.id}/preview`)
      .then(r => (r.ok ? r.json() : null))
      .then((d: ShotPreview | null) => setPreview(d))
      .catch(() => {});
  }, [shot.id]);

  const thumbUrl = preview?.thumbnail?.web ?? null;
  const frames = shot.frame_start != null && shot.frame_end != null
    ? `${shot.frame_start}–${shot.frame_end}f`
    : null;

  return (
    <div
      onClick={() => onSelect(shot)}
      className={`${ColorClasses.bgCard} border rounded overflow-hidden cursor-pointer transition-all group relative ${
        selected
          ? 'border-[#0ea5e9] shadow-lg shadow-[#0ea5e9]/15'
          : `${ColorClasses.borderDefault} hover:border-[#3a3a3a]`
      }`}
    >
      {/* 缩略图 */}
      <div className="aspect-video bg-[#0d0e10] relative flex items-center justify-center overflow-hidden">
        {thumbUrl && !thumbErr ? (
          <img
            src={thumbUrl}
            alt={shot.name}
            onError={() => setThumbErr(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="flex flex-col items-center gap-1 text-gray-700">
            {thumbErr
              ? <ImageOff className="w-6 h-6" />
              : <Loader2 className="w-5 h-5 animate-spin text-gray-600" />}
          </div>
        )}

        {/* 视频图标（有 video 时显示） */}
        {preview?.video?.web && (
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40">
            <Play className="w-6 h-6 text-white fill-white" />
          </div>
        )}

        {/* process badge */}
        {preview && (
          <span className={`absolute bottom-1.5 right-1.5 text-[8px] font-mono uppercase px-1.5 py-0.5 rounded border ${processClass(preview.process)}`}>
            {preview.process}
          </span>
        )}
      </div>

      {/* 卡片信息 */}
      <div className="p-2.5">
        <div className="font-bold text-xs text-white truncate">{shot.name}</div>
        <div className="flex items-center justify-between mt-1">
          <span className="text-[9px] text-gray-500 truncate">
            {[shot.sequence_name, shot.episode_name].filter(Boolean).join(' / ') || '—'}
          </span>
          {frames && <span className="text-[9px] text-gray-600 font-mono shrink-0">{frames}</span>}
        </div>
      </div>

      {/* hover 浮层：详细信息 */}
      <div className={`absolute inset-0 rounded pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-2 bg-gradient-to-t from-black/80 via-black/20 to-transparent`}>
        <div className="flex flex-wrap gap-1 mb-1">
          {preview?.version && (
            <span className="text-[8px] bg-black/70 text-gray-300 px-1.5 py-0.5 rounded font-mono">
              v{preview.version}
            </span>
          )}
          {preview?.task && (
            <span className="text-[8px] bg-black/70 text-gray-400 px-1.5 py-0.5 rounded">
              {preview.task}
            </span>
          )}
          {frames && (
            <span className="text-[8px] bg-black/70 text-gray-400 px-1.5 py-0.5 rounded font-mono">
              {frames}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── ShotRow（列表模式）─────────────────────────────────────────────────────

function ShotRow({
  shot, selected, onSelect,
}: {
  shot: KidooShot; selected: boolean; onSelect: (s: KidooShot) => void;
}) {
  const [preview, setPreview] = useState<ShotPreview | null>(null);
  const fetched = useRef(false);

  useEffect(() => {
    if (fetched.current) return;
    fetched.current = true;
    fetch(`/api/v1/kidoo/shots/${shot.id}/preview`)
      .then(r => (r.ok ? r.json() : null))
      .then((d: ShotPreview | null) => setPreview(d))
      .catch(() => {});
  }, [shot.id]);

  const frames = shot.frame_start != null && shot.frame_end != null
    ? `${shot.frame_start}–${shot.frame_end}`
    : '—';

  return (
    <div
      onClick={() => onSelect(shot)}
      className={`flex items-center gap-3 px-4 py-2 cursor-pointer border-l-2 transition-all text-xs ${
        selected
          ? 'border-[#0ea5e9] bg-[#0ea5e9]/8 text-white'
          : `border-transparent text-gray-400 hover:bg-[#1e1f22] hover:text-gray-200 ${ColorClasses.borderDefault}`
      }`}
    >
      <Clapperboard className="w-3.5 h-3.5 shrink-0 text-gray-600" />

      {/* 镜头名 */}
      <span className="w-36 shrink-0 font-medium text-white truncate">{shot.name}</span>

      {/* 序列 */}
      <span className="w-24 shrink-0 text-[10px] text-gray-500 truncate">
        {shot.sequence_name || '—'}
      </span>

      {/* 集 */}
      <span className="w-20 shrink-0 text-[10px] text-gray-600 truncate">
        {shot.episode_name || '—'}
      </span>

      {/* 帧范围 */}
      <span className="w-20 shrink-0 text-[10px] text-gray-600 font-mono">{frames}</span>

      {/* process badge */}
      <div className="flex-1">
        {preview ? <ProcessBadge process={preview.process} /> : null}
      </div>

      {/* version */}
      {preview?.version && (
        <span className="text-[9px] text-gray-600 font-mono shrink-0">v{preview.version}</span>
      )}
    </div>
  );
}

// ─── SequenceGroup ───────────────────────────────────────────────────────────

function SequenceGroup({
  name, shots, selectedShotId, onSelect, viewMode, color,
}: {
  name: string;
  shots: KidooShot[];
  selectedShotId: string | null;
  onSelect: (s: KidooShot) => void;
  viewMode: ViewMode;
  color: string;
}) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="mb-4">
      {/* 分组 header */}
      <button
        onClick={() => setCollapsed(v => !v)}
        className="flex items-center gap-2 w-full px-1 py-1.5 text-left group hover:text-white transition-colors"
      >
        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest group-hover:text-gray-200 transition-colors">
          {name}
        </span>
        <span className="text-[9px] text-gray-600 font-mono">({shots.length})</span>
        <div className="flex-1" />
        {collapsed
          ? <ChevronDown className="w-3 h-3 text-gray-600" />
          : <ChevronUp className="w-3 h-3 text-gray-600" />}
      </button>

      {!collapsed && (
        viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {shots.map(shot => (
              <ShotCard
                key={shot.id}
                shot={shot}
                selected={selectedShotId === shot.id}
                onSelect={onSelect}
              />
            ))}
          </div>
        ) : (
          <div className={`rounded border ${ColorClasses.borderDefault} overflow-hidden`}>
            {/* 列表表头 */}
            <div className={`flex items-center gap-3 px-4 py-1.5 ${ColorClasses.bgSecondary} border-b ${ColorClasses.borderDefault}`}>
              {['镜头', '序列', '集', '帧范围', '流程', '版本'].map(h => (
                <span key={h} className="text-[9px] text-gray-600 uppercase tracking-wider w-20 first:w-36">{h}</span>
              ))}
            </div>
            {shots.map(shot => (
              <ShotRow
                key={shot.id}
                shot={shot}
                selected={selectedShotId === shot.id}
                onSelect={onSelect}
              />
            ))}
          </div>
        )
      )}
    </div>
  );
}

// ─── Lightbox ────────────────────────────────────────────────────────────────

function Lightbox({ src, onClose }: { src: string; onClose: () => void }) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm"
      onClick={onClose}
    >
      <button className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors">
        <X className="w-6 h-6" />
      </button>
      <img
        src={src}
        alt=""
        className="max-w-[90vw] max-h-[90vh] rounded shadow-2xl object-contain"
        onClick={e => e.stopPropagation()}
      />
    </div>
  );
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

// ─── ShotDetailPanel ─────────────────────────────────────────────────────────

function ShotDetailPanel({
  shot, onClose,
}: {
  shot: KidooShot; onClose: () => void;
}) {
  const { data: preview, loading } = useFetch<ShotPreview>(`/api/v1/kidoo/shots/${shot.id}/preview`);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const totalFrames = shot.frame_start != null && shot.frame_end != null
    ? shot.frame_end - shot.frame_start
    : null;

  return (
    <div className={`w-72 shrink-0 ${ColorClasses.bgCard} border-l ${ColorClasses.borderDefault} flex flex-col overflow-hidden`}>
      {/* header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#242528]">
        <span className="text-xs font-bold text-white truncate">{shot.name}</span>
        <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors ml-2 shrink-0">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {loading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-5 h-5 animate-spin text-gray-600" />
          </div>
        )}

        {/* 视频预览 —— Vidstack WebCodecs 播放器 */}
        {preview?.video?.web && (
          <MediaPlayer
            key={preview.video.web}
            src={preview.video.web}
            poster={preview.thumbnail?.web ?? undefined}
            className="w-full rounded overflow-hidden border border-[#2a2a2e]"
          >
            <MediaProvider />
            <DefaultVideoLayout icons={defaultLayoutIcons} />
          </MediaPlayer>
        )}

        {/* 缩略图（可点击放大） */}
        {preview && !preview.video?.web && preview.thumbnail?.web && (
          <div
            className="relative cursor-zoom-in group"
            onClick={() => setLightboxSrc(preview.thumbnail!.web)}
          >
            <img
              src={preview.thumbnail.web}
              alt={shot.name}
              className="w-full rounded border border-[#2a2a2e] group-hover:brightness-75 transition-all"
            />
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <span className="text-[10px] text-white bg-black/60 px-2 py-1 rounded">点击放大</span>
            </div>
          </div>
        )}

        {/* 版本 / 流程 / 任务 badges */}
        {preview && (
          <div className="flex flex-wrap gap-1.5">
            {preview.version && (
              <span className="text-[9px] font-mono bg-[#1e1f22] text-gray-300 border border-[#2e2f33] px-2 py-1 rounded">
                v{preview.version}
              </span>
            )}
            {preview.process && <ProcessBadge process={preview.process} />}
            {preview.task && (
              <span className="text-[9px] bg-[#1e1f22] text-gray-400 border border-[#2e2f33] px-2 py-1 rounded">
                {preview.task}
              </span>
            )}
          </div>
        )}

        {/* 帧范围可视化 */}
        {shot.frame_start != null && shot.frame_end != null && totalFrames !== null && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-[9px] text-gray-500">
              <span className="font-mono">{shot.frame_start}</span>
              <span className="text-gray-600">{totalFrames} 帧</span>
              <span className="font-mono">{shot.frame_end}</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#1e1f22] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0ea5e9] to-[#8b5cf6]"
                style={{ width: `${Math.min(100, (totalFrames / 300) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* 元数据 */}
        <div className="space-y-2 text-[10px] border-t border-[#242528] pt-3">
          {([
            ['镜头 ID', shot.id.slice(0, 8) + '...'],
            ['类型',    shot.shot_type   || '—'],
            ['集',      shot.episode_name  || '—'],
            ['序列',    shot.sequence_name || '—'],
          ] as [string, string][]).map(([label, val]) => (
            <div key={label} className="flex justify-between">
              <span className="text-gray-500">{label}</span>
              <span className="text-gray-400 font-mono truncate ml-2">{val}</span>
            </div>
          ))}
        </div>

        {/* NAS 路径 */}
        {preview?.thumbnail?.nas && (
          <div className="space-y-1 text-[10px] border-t border-[#242528] pt-3">
            <span className="text-gray-600 uppercase tracking-wider text-[9px]">NAS 路径</span>
            <div className="flex items-center gap-2 bg-[#0d0e10] rounded px-2 py-1.5">
              <span className="text-gray-500 font-mono truncate flex-1 text-[9px]">
                {preview.thumbnail.nas}
              </span>
              <CopyButton text={preview.thumbnail.nas} />
            </div>
          </div>
        )}
      </div>

      {lightboxSrc && <Lightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />}
    </div>
  );
}

// ─── KidooPanel（主组件）────────────────────────────────────────────────────

export default function KidooPanel() {
  const { data: projects, loading: projectsLoading } = useAsync<KidooProject[]>(
    () => api.kidoo.getProjects(),
    []
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [shotSearch, setShotSearch] = useState('');
  const [selectedShot, setSelectedShot] = useState<KidooShot | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  const { data: shots, loading: shotsLoading } = useAsync<KidooShot[]>(
    selectedProjectId ? () => api.kidoo.getShots(selectedProjectId) : null,
    [selectedProjectId]
  );

  const selectedProject = projects?.find(p => p.id === selectedProjectId) ?? null;

  const filteredShots = (shots ?? []).filter(s =>
    s.name.toLowerCase().includes(shotSearch.toLowerCase()) ||
    (s.sequence_name ?? '').toLowerCase().includes(shotSearch.toLowerCase())
  );

  // 按 sequence_name 分组
  const groups: { name: string; shots: KidooShot[] }[] = [];
  const groupMap = new Map<string, KidooShot[]>();
  filteredShots.forEach(s => {
    const key = s.sequence_name ?? '未分类';
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(s);
  });
  groupMap.forEach((list, name) => groups.push({ name, shots: list }));

  // 统计
  const sequenceCount = new Set((shots ?? []).map(s => s.sequence_name).filter(Boolean)).size;

  const handleSelectProject = useCallback((id: string) => {
    setSelectedProjectId(id);
    setSelectedShot(null);
    setShotSearch('');
  }, []);

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* ── 左侧：项目列表 ── */}
      <div className={`w-52 shrink-0 ${ColorClasses.bgSecondary} border-r ${ColorClasses.borderDefault} flex flex-col overflow-hidden`}>
        <div className="px-3 py-3 border-b border-[#242528]">
          <div className="text-[9px] font-bold text-gray-500 uppercase tracking-widest">Kidoo 项目</div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {projectsLoading && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-4 h-4 animate-spin text-gray-600" />
            </div>
          )}
          {projects?.map(proj => {
            const color = hashColor(proj.code);
            const isActive = selectedProjectId === proj.id;
            return (
              <div
                key={proj.id}
                onClick={() => handleSelectProject(proj.id)}
                className={`flex items-center gap-2 px-3 py-2.5 cursor-pointer transition-all text-xs border-l-2 ${
                  isActive
                    ? 'bg-[#1a1b1e] text-white'
                    : 'border-transparent text-gray-400 hover:bg-[#1e1f22] hover:text-gray-200'
                }`}
                style={{ borderLeftColor: isActive ? color : 'transparent' }}
              >
                {/* 色点 */}
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />

                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium">{proj.name}</div>
                  <div className="text-[9px] font-mono mt-0.5" style={{ color }}>
                    {proj.code}
                  </div>
                </div>

                {isActive && <ChevronRight className="w-3 h-3 shrink-0" style={{ color }} />}
              </div>
            );
          })}
          {!projectsLoading && projects?.length === 0 && (
            <div className="px-3 py-6 text-center text-[10px] text-gray-600">暂无项目数据</div>
          )}
        </div>
      </div>

      {/* ── 中间：镜头内容 ── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* 顶部工具栏 */}
        <div className={`flex items-center gap-3 px-4 py-2.5 border-b ${ColorClasses.borderDefault} ${ColorClasses.bgCard} shrink-0`}>
          {selectedProject ? (
            <>
              <Film className="w-4 h-4 text-gray-500 shrink-0" />
              <span className="text-xs font-bold text-white">{selectedProject.name}</span>

              {/* 统计 */}
              <div className="flex items-center gap-3 ml-1">
                <span className="text-[10px] text-gray-600">
                  <span className="text-gray-400 font-mono">{filteredShots.length}</span> 镜头
                </span>
                {sequenceCount > 0 && (
                  <span className="text-[10px] text-gray-600">
                    <span className="text-gray-400 font-mono">{sequenceCount}</span> 序列
                  </span>
                )}
              </div>

              <div className="flex-1" />

              {/* 搜索 */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-600" />
                <input
                  type="text"
                  value={shotSearch}
                  onChange={e => setShotSearch(e.target.value)}
                  placeholder="搜索镜头 / 序列"
                  className={`${ColorClasses.bgHover} border ${ColorClasses.borderLight} rounded pl-8 pr-3 py-1.5 text-[10px] text-white outline-none w-44 placeholder:text-gray-600 focus:border-[#0ea5e9]/50 transition-colors`}
                />
              </div>

              {/* 视图切换 */}
              <div className={`flex items-center border ${ColorClasses.borderDefault} rounded overflow-hidden`}>
                <button
                  onClick={() => setViewMode('grid')}
                  className={`px-2 py-1.5 transition-colors ${viewMode === 'grid' ? 'bg-[#0ea5e9]/15 text-[#0ea5e9]' : 'text-gray-500 hover:text-gray-300'}`}
                  title="网格视图"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`px-2 py-1.5 transition-colors ${viewMode === 'list' ? 'bg-[#0ea5e9]/15 text-[#0ea5e9]' : 'text-gray-500 hover:text-gray-300'}`}
                  title="列表视图"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <span className="text-[10px] text-gray-600">← 选择左侧项目以浏览镜头</span>
          )}
        </div>

        {/* 镜头内容区 */}
        <div className="flex-1 overflow-y-auto p-4">
          {/* 空状态：未选项目 */}
          {!selectedProjectId && (
            <div className="flex flex-col items-center justify-center h-full text-center text-gray-600 gap-3">
              <Film className="w-12 h-12 stroke-1 text-gray-700" />
              <p className="text-sm font-medium text-gray-500">选择项目</p>
              <p className="text-[11px] max-w-xs leading-relaxed">
                从左侧选择一个 Kidoo 项目，即可浏览其所有镜头的缩略图与版本预览。
              </p>
            </div>
          )}

          {/* 加载中 */}
          {shotsLoading && (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-5 h-5 animate-spin text-gray-600" />
            </div>
          )}

          {/* 空状态：无镜头 */}
          {!shotsLoading && selectedProjectId && filteredShots.length === 0 && (
            <div className="flex items-center justify-center py-16 text-[11px] text-gray-600">
              {shotSearch ? `无匹配镜头 "${shotSearch}"` : '该项目暂无镜头数据'}
            </div>
          )}

          {/* 分组渲染 */}
          {filteredShots.length > 0 && groups.map(group => (
            <SequenceGroup
              key={group.name}
              name={group.name}
              shots={group.shots}
              selectedShotId={selectedShot?.id ?? null}
              onSelect={setSelectedShot}
              viewMode={viewMode}
              color={selectedProject ? hashColor(selectedProject.code + group.name) : '#0ea5e9'}
            />
          ))}
        </div>
      </div>

      {/* ── 右侧：镜头详情 ── */}
      {selectedShot && (
        <ShotDetailPanel
          shot={selectedShot}
          onClose={() => setSelectedShot(null)}
        />
      )}
    </div>
  );
}
