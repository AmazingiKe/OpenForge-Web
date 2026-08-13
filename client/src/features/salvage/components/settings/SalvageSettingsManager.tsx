/**
 * 职责: Salvage 运行配置 Manager
 *   - 主活动项目根（MVP 单条，表层支持多条；通过 settings.primary_active_root_id 选定）
 *   - 归档目标根（多条，可设默认、可启用/停用、软删）
 *   - 运行时 KV 配置（状态阈值 / 项目识别正则 / 黑白名单 / 归档保留 / 扫描默认 / 保护策略）
 * 场景: 全局 SettingsPage 的 salvage-config sub-tab；Salvage 操作页不再画 CRUD
 * 可替换性: 真实接口由 shared/api/salvage/{activeRoots,archiveTargets,settings} 提供
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Settings as SettingsIcon, Plus, Trash2, Star, Loader2, RefreshCw, AlertCircle, Save, X } from 'lucide-react';
import {
  activeRootsApi,
  archiveTargetsApi,
  settingsApi,
  excludedNamesApi,
  SETTING_KEYS,
  type ActiveRoot,
  type ArchiveTarget,
  type SettingItem,
  type ScanBudgetsValue,
  type ExcludedName,
  SalvageApiError,
} from '@/shared/api/salvage';

export function SalvageSettingsManager() {
  return (
    <div className="p-6 max-w-[960px] mx-auto space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-text-base mb-1 flex items-center gap-2">
          <SettingsIcon size={22} className="text-primary" /> Salvage 运行配置
        </h1>
        <p className="text-sm text-text-muted">
          主活动项目根 / 归档目标根 —— 后端写入 <code className="font-mono">salvage_active_roots</code> &amp; <code className="font-mono">salvage_archive_targets</code>
        </p>
      </header>

      <ActiveRootsCard />
      <ExcludedNamesCard />
      <ArchiveTargetsCard />
      <KVSettingsCard />
    </div>
  );
}

/* ============================== ActiveRoots ============================== */

function ActiveRootsCard() {
  const [items, setItems] = useState<ActiveRoot[]>([]);
  const [primaryId, setPrimaryId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftPath, setDraftPath] = useState('');
  const [draftLabel, setDraftLabel] = useState('');
  const [draftIncludeChildren, setDraftIncludeChildren] = useState(false);
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await activeRootsApi.list(false);
      setItems(res.items);
      setPrimaryId(res.primary_id ?? null);
    } catch (e) {
      setError(formatErr(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const onCreate = async () => {
    const path = draftPath.trim();
    if (path === '') {
      setError('路径不能为空');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await activeRootsApi.create({
        path,
        label: draftLabel.trim() || undefined,
        include_children: draftIncludeChildren,
      });
      setDraftPath('');
      setDraftLabel('');
      setDraftIncludeChildren(false);
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    } finally {
      setCreating(false);
    }
  };

  const onSetPrimary = async (id: string) => {
    setError(null);
    try {
      await activeRootsApi.setPrimary(id);
      setPrimaryId(id);
    } catch (e) {
      setError(formatErr(e));
    }
  };

  const onToggleEnabled = async (item: ActiveRoot) => {
    setError(null);
    try {
      await activeRootsApi.update(item.id, { enabled: !item.enabled });
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    }
  };

  const onToggleIncludeChildren = async (item: ActiveRoot) => {
    setError(null);
    try {
      await activeRootsApi.update(item.id, { include_children: !item.include_children });
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    }
  };

  const onDelete = async (id: string) => {
    if (!confirm('确认删除该活动根？指向该根的项目记录会失去关联根。')) {
      return;
    }
    setError(null);
    try {
      await activeRootsApi.remove(id);
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    }
  };

  return (
    <section className="bg-surface-elevated rounded-xl border border-surface-border p-5">
      <CardHeader title="📡 主活动项目根" hint="项目扫描的来源；MVP 仅一个被选为 primary，其它先存表备用" onRefresh={refresh} loading={loading} />
      {error && <ErrorBar message={error} />}

      <div className="mt-3 space-y-1.5">
        {items.length === 0 && !loading && (
          <EmptyHint text="尚未配置任何主活动根 —— 项目扫描将整体 idle" />
        )}
        {items.map((it) => {
          const isPrimary = it.id === primaryId;
          return (
            <div key={it.id} className="flex items-center gap-3 py-2 px-3 rounded-lg border border-surface-border bg-surface-base">
              <button
                type="button"
                onClick={() => onSetPrimary(it.id)}
                title={isPrimary ? '当前 primary' : '设为 primary'}
                className={`shrink-0 ${isPrimary ? 'text-warning' : 'text-text-muted hover:text-warning'}`}
              >
                <Star size={16} className={isPrimary ? 'fill-warning' : ''} />
              </button>
              <div className="flex-1 min-w-0 flex items-center gap-2">
                <div className="text-sm font-mono truncate text-text-base">{it.path}</div>
                {it.include_children && (
                  <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-primary/15 text-primary">含子目录</span>
                )}
                {it.label && <div className="text-xs text-text-muted truncate">{it.label}</div>}
              </div>
              <label className="flex items-center gap-1.5 text-xs text-text-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={it.include_children}
                  onChange={() => onToggleIncludeChildren(it)}
                />
                子目录
              </label>
              <label className="flex items-center gap-1.5 text-xs text-text-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={it.enabled}
                  onChange={() => onToggleEnabled(it)}
                />
                启用
              </label>
              <button
                type="button"
                onClick={() => onDelete(it.id)}
                className="text-text-muted hover:text-red-500 transition-colors"
                title="删除"
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 items-center">
        <input
          value={draftPath}
          onChange={(e) => setDraftPath(e.target.value)}
          placeholder="路径（例: D:/projects 或 \\nas01\share\projects）"
          className="flex-1 min-w-[260px] px-3 py-1.5 rounded-md text-sm border border-surface-border bg-surface-base font-mono"
        />
        <input
          value={draftLabel}
          onChange={(e) => setDraftLabel(e.target.value)}
          placeholder="标签（可选）"
          className="w-[160px] px-3 py-1.5 rounded-md text-sm border border-surface-border bg-surface-base"
        />
        <label className="flex items-center gap-1.5 text-xs text-text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={draftIncludeChildren}
            onChange={(e) => setDraftIncludeChildren(e.target.checked)}
          />
          包含子目录
        </label>
        <button
          type="button"
          onClick={onCreate}
          disabled={creating}
          className="px-3 py-1.5 rounded-md text-sm font-medium bg-primary text-text-inverse flex items-center gap-1.5 disabled:opacity-60"
        >
          {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} 新增
        </button>
      </div>
    </section>
  );
}

/* ============================== ExcludedNames（非项目名称黑名单）============================== */

function ExcludedNamesCard() {
  const [items, setItems] = useState<ExcludedName[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftReason, setDraftReason] = useState('');
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await excludedNamesApi.list(false));
    } catch (e) {
      setError(formatErr(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const onCreate = async () => {
    const name = draftName.trim();
    if (name === '') {
      setError('名称不能为空');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await excludedNamesApi.create(name, draftReason.trim() || undefined);
      setDraftName('');
      setDraftReason('');
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    } finally {
      setCreating(false);
    }
  };

  const onDelete = async (id: string) => {
    setError(null);
    try {
      await excludedNamesApi.remove(id);
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    }
  };

  return (
    <section className="bg-surface-elevated rounded-xl border border-surface-border p-5">
      <CardHeader
        title="🚫 非项目名称黑名单"
        hint="这些文件夹名肯定不是项目（如 forge_core / Program Files）；扫描跳过、列表不显示，可逆不删数据"
        onRefresh={refresh}
        loading={loading}
      />
      {error && <ErrorBar message={error} />}

      <div className="mt-3 space-y-1.5">
        {items.length === 0 && !loading && (
          <EmptyHint text="黑名单为空 —— 所有一级子目录都会被当作项目" />
        )}
        {items.map((it) => (
          <div key={it.id} className="flex items-center gap-3 py-2 px-3 rounded-lg border border-surface-border bg-surface-base">
            <div className="flex-1 min-w-0 flex items-center gap-2">
              <div className="text-sm font-mono truncate text-text-base">{it.name}</div>
              {it.reason && <div className="text-xs text-text-muted truncate">— {it.reason}</div>}
            </div>
            <button
              type="button"
              onClick={() => onDelete(it.id)}
              className="text-text-muted hover:text-red-500 transition-colors"
              title="移出黑名单（该名称将重新被当作项目）"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 items-center">
        <input
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          placeholder="文件夹名（精确，大小写不敏感）"
          className="flex-1 min-w-[220px] px-3 py-1.5 rounded-md text-sm border border-surface-border bg-surface-base font-mono"
        />
        <input
          value={draftReason}
          onChange={(e) => setDraftReason(e.target.value)}
          placeholder="备注（可选）"
          className="w-[200px] px-3 py-1.5 rounded-md text-sm border border-surface-border bg-surface-base"
        />
        <button
          type="button"
          onClick={onCreate}
          disabled={creating}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm bg-primary text-text-inverse hover:bg-primary-dark transition-colors disabled:opacity-60"
        >
          {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
          加入黑名单
        </button>
      </div>
    </section>
  );
}

/* ============================== ArchiveTargets ============================== */

function ArchiveTargetsCard() {
  const [items, setItems] = useState<ArchiveTarget[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftPath, setDraftPath] = useState('');
  const [draftLabel, setDraftLabel] = useState('');
  const [draftIncludeChildren, setDraftIncludeChildren] = useState(false);
  const [draftIsDefault, setDraftIsDefault] = useState(false);
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await archiveTargetsApi.list(false);
      setItems(res.items);
    } catch (e) {
      setError(formatErr(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const onCreate = async () => {
    const path = draftPath.trim();
    if (path === '') {
      setError('路径不能为空');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await archiveTargetsApi.create({
        path,
        label: draftLabel.trim() || undefined,
        include_children: draftIncludeChildren,
        is_default: draftIsDefault,
      });
      setDraftPath('');
      setDraftLabel('');
      setDraftIncludeChildren(false);
      setDraftIsDefault(false);
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    } finally {
      setCreating(false);
    }
  };

  const onSetDefault = async (item: ArchiveTarget) => {
    if (item.is_default) {
      return;
    }
    setError(null);
    try {
      await archiveTargetsApi.update(item.id, { is_default: true });
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    }
  };

  const onToggleEnabled = async (item: ArchiveTarget) => {
    setError(null);
    try {
      await archiveTargetsApi.update(item.id, { enabled: !item.enabled });
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    }
  };

  const onToggleIncludeChildren = async (item: ArchiveTarget) => {
    setError(null);
    try {
      await archiveTargetsApi.update(item.id, { include_children: !item.include_children });
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    }
  };

  const onDelete = async (id: string) => {
    if (!confirm('确认删除该归档目标？历史 job 引用仍保留外键。')) {
      return;
    }
    setError(null);
    try {
      await archiveTargetsApi.remove(id);
      await refresh();
    } catch (e) {
      setError(formatErr(e));
    }
  };

  return (
    <section className="bg-surface-elevated rounded-xl border border-surface-border p-5">
      <CardHeader title="📦 归档目标根" hint="可多个；创建归档 job 不指定 target_id 时使用默认项" onRefresh={refresh} loading={loading} />
      {error && <ErrorBar message={error} />}

      <div className="mt-3 space-y-1.5">
        {items.length === 0 && !loading && (
          <EmptyHint text="尚未配置任何归档目标 —— 归档 lane 创建 job 时会拒绝" />
        )}
        {items.map((it) => (
          <div key={it.id} className="flex items-center gap-3 py-2 px-3 rounded-lg border border-surface-border bg-surface-base">
            <button
              type="button"
              onClick={() => onSetDefault(it)}
              title={it.is_default ? '当前默认' : '设为默认'}
              className={`shrink-0 ${it.is_default ? 'text-warning' : 'text-text-muted hover:text-warning'}`}
            >
              <Star size={16} className={it.is_default ? 'fill-warning' : ''} />
            </button>
            <div className="flex-1 min-w-0 flex items-center gap-2">
              <div className="text-sm font-mono truncate text-text-base">{it.path}</div>
              {it.include_children && (
                <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-primary/15 text-primary">含子目录</span>
              )}
              {it.label && <div className="text-xs text-text-muted truncate">{it.label}</div>}
            </div>
            <label className="flex items-center gap-1.5 text-xs text-text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={it.include_children}
                onChange={() => onToggleIncludeChildren(it)}
              />
              子目录
            </label>
            <label className="flex items-center gap-1.5 text-xs text-text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={it.enabled}
                onChange={() => onToggleEnabled(it)}
              />
              启用
            </label>
            <button
              type="button"
              onClick={() => onDelete(it.id)}
              className="text-text-muted hover:text-red-500 transition-colors"
              title="软删"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 items-center">
        <input
          value={draftPath}
          onChange={(e) => setDraftPath(e.target.value)}
          placeholder="路径（例: E:/archive 或 \\nas01\share\archive）"
          className="flex-1 min-w-[260px] px-3 py-1.5 rounded-md text-sm border border-surface-border bg-surface-base font-mono"
        />
        <input
          value={draftLabel}
          onChange={(e) => setDraftLabel(e.target.value)}
          placeholder="标签（可选）"
          className="w-[160px] px-3 py-1.5 rounded-md text-sm border border-surface-border bg-surface-base"
        />
        <label className="flex items-center gap-1.5 text-xs text-text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={draftIncludeChildren}
            onChange={(e) => setDraftIncludeChildren(e.target.checked)}
          />
          包含子目录
        </label>
        <label className="flex items-center gap-1.5 text-xs text-text-muted cursor-pointer">
          <input type="checkbox" checked={draftIsDefault} onChange={(e) => setDraftIsDefault(e.target.checked)} />
          设为默认
        </label>
        <button
          type="button"
          onClick={onCreate}
          disabled={creating}
          className="px-3 py-1.5 rounded-md text-sm font-medium bg-primary text-text-inverse flex items-center gap-1.5 disabled:opacity-60"
        >
          {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} 新增
        </button>
      </div>
    </section>
  );
}

/* ============================== shared bits ============================== */

interface CardHeaderProps {
  title: string;
  hint: string;
  loading: boolean;
  onRefresh: () => void;
}

function CardHeader({ title, hint, loading, onRefresh }: CardHeaderProps) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold text-text-base">{title}</h2>
        <p className="text-xs text-text-muted mt-0.5">{hint}</p>
      </div>
      <button
        type="button"
        onClick={onRefresh}
        className="text-text-muted hover:text-text-base transition-colors p-1"
        title="刷新"
      >
        {loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
      </button>
    </div>
  );
}

function ErrorBar({ message }: { message: string }) {
  return (
    <div className="mt-3 bg-red-500/10 border border-red-500/30 rounded-md p-2 text-xs text-red-500 flex items-start gap-1.5">
      <AlertCircle size={14} className="shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
  );
}

function EmptyHint({ text }: { text: string }) {
  return (
    <div className="py-6 text-center text-sm text-text-muted">{text}</div>
  );
}

function formatErr(e: unknown): string {
  if (e instanceof SalvageApiError) {
    return e.message;
  }
  if (e instanceof Error) {
    return e.message;
  }
  return String(e);
}

/* ============================== KV Settings ============================== */

/**
 * KVSettingsCard
 * 职责: 渲染 salvage_settings 表里所有运行时可调 KV，按 key 派发控件
 * 场景: SalvageSettingsManager 第三块；与 ActiveRoots / ArchiveTargets 同视觉
 * 可替换性: 新增 key 只需扩展 KV_SECTIONS + renderEditor
 */

interface KVSectionMeta {
  key: string;
  title: string;
  hint: string;
}

// 渲染顺序与中文标题；不在 schema 里的 key 自动忽略
const KV_SECTIONS: KVSectionMeta[] = [
  { key: SETTING_KEYS.STATUS_THRESHOLDS,     title: '状态阈值（天）',     hint: '影响项目卡片"活跃 / 闲置 / 未处理"判定' },
  { key: SETTING_KEYS.ARCHIVE_RETENTION_DAYS,title: '归档保留天数',       hint: '归档完成后源目录改名保留多少天；过期由 sweeper 真删' },
  { key: SETTING_KEYS.SCAN_DEFAULT_MODE,     title: '默认扫描模式',       hint: 'fast=mtime 探针，deep=全量重算 Top5' },
  { key: SETTING_KEYS.TOP_DIRS_SAMPLE_COUNT, title: '详情抽屉 Top N',     hint: '展示几个最大的子目录' },
  { key: SETTING_KEYS.PROTECT_BLOCKS_ARCHIVE,title: '保护标记阻止归档',   hint: '开 → 保护项目需走强制归档流程' },
  { key: SETTING_KEYS.SCAN_BUDGETS,          title: '扫描预算',           hint: '超预算即标记"部分测量"并保留旧精确值，不会用残值冒充完整体积' },
];

function KVSettingsCard() {
  const [items, setItems] = useState<SettingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState<Record<string, unknown>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await settingsApi.list();
      setItems(data);
      setDirty({});
    } catch (e) {
      setError(formatErr(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const itemMap = useMemo(() => {
    const out: Record<string, SettingItem> = {};
    for (const it of items) {
      out[it.key] = it;
    }
    return out;
  }, [items]);

  const getCurrent = (key: string): unknown => {
    if (Object.prototype.hasOwnProperty.call(dirty, key)) {
      return dirty[key];
    }
    return itemMap[key]?.value;
  };

  const setLocal = (key: string, value: unknown) => {
    setDirty((prev) => ({ ...prev, [key]: value }));
  };

  const discard = (key: string) => {
    setDirty((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const save = async (key: string) => {
    if (!Object.prototype.hasOwnProperty.call(dirty, key)) {
      return;
    }
    setSavingKey(key);
    setError(null);
    try {
      const updated = await settingsApi.patch(key, dirty[key], 'forge_web');
      setItems((prev) => prev.map((it) => (it.key === key ? updated : it)));
      discard(key);
    } catch (e) {
      setError(formatErr(e));
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <section className="bg-surface-elevated rounded-xl border border-surface-border p-5">
      <CardHeader
        title="⚙️ 运行时配置"
        hint="状态阈值 / 项目识别 / 归档与扫描策略 —— 后端写入 salvage_settings (KV)"
        onRefresh={refresh}
        loading={loading}
      />
      {error && <ErrorBar message={error} />}

      <div className="mt-3 space-y-2">
        {items.length === 0 && !loading && (
          <EmptyHint text="尚未注入默认配置（首次启动会自动写入；可重启服务）" />
        )}
        {KV_SECTIONS.map((sec) => {
          const item = itemMap[sec.key];
          if (!item) {
            return null;
          }
          const isDirty = Object.prototype.hasOwnProperty.call(dirty, sec.key);
          const isSaving = savingKey === sec.key;
          return (
            <div key={sec.key} className="py-2 px-3 rounded-lg border border-surface-border bg-surface-base">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-text-base">{sec.title}</span>
                    {isDirty && (
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-warning" title="未保存" />
                    )}
                  </div>
                  <div className="text-[11px] text-text-muted mt-0.5">{sec.hint}</div>
                </div>
                <div className="shrink-0 flex items-center gap-1">
                  {isDirty && (
                    <button
                      type="button"
                      onClick={() => discard(sec.key)}
                      disabled={isSaving}
                      className="px-2 py-1 rounded text-xs text-text-muted hover:bg-surface-hover"
                      title="撤销"
                    >
                      <X size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => save(sec.key)}
                    disabled={!isDirty || isSaving}
                    className="px-2.5 py-1 rounded text-xs font-medium bg-primary text-text-inverse disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    {isSaving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                    保存
                  </button>
                </div>
              </div>
              <div>{renderKVEditor(sec.key, getCurrent(sec.key), (v) => setLocal(sec.key, v))}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function renderKVEditor(key: string, value: unknown, onChange: (v: unknown) => void): React.ReactNode {
  switch (key) {
    case SETTING_KEYS.STATUS_THRESHOLDS:
      return <StatusThresholdsField value={value} onChange={onChange} />;
    case SETTING_KEYS.ARCHIVE_RETENTION_DAYS:
    case SETTING_KEYS.TOP_DIRS_SAMPLE_COUNT:
      return <NumberField value={value} onChange={onChange} min={0} />;
    case SETTING_KEYS.SCAN_DEFAULT_MODE:
      return (
        <SelectField
          value={value}
          onChange={onChange}
          options={[
            { value: 'fast', label: 'fast · mtime 探针（推荐）' },
            { value: 'deep', label: 'deep · 全量重算 Top5' },
          ]}
        />
      );
    case SETTING_KEYS.PROTECT_BLOCKS_ARCHIVE:
      return <BoolField value={value} onChange={onChange} />;
    case SETTING_KEYS.SCAN_BUDGETS:
      return <ScanBudgetsField value={value} onChange={onChange} />;
    default:
      return (
        <pre className="font-mono text-[11px] text-text-muted bg-surface-base rounded p-1.5 overflow-x-auto">
          {JSON.stringify(value, null, 2)}
        </pre>
      );
  }
}

function StatusThresholdsField({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const v = (value as { active_days?: number; idle_days?: number }) ?? {};
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="flex flex-col text-xs text-text-muted">
        <span className="mb-1">活跃阈值 (天)</span>
        <input
          type="number"
          min={1}
          value={v.active_days ?? 14}
          onChange={(e) => onChange({ ...v, active_days: Number(e.target.value) || 0 })}
          className="px-2 py-1.5 rounded border border-surface-border bg-surface-base text-sm text-text-base"
        />
      </label>
      <label className="flex flex-col text-xs text-text-muted">
        <span className="mb-1">闲置阈值 (天)</span>
        <input
          type="number"
          min={1}
          value={v.idle_days ?? 60}
          onChange={(e) => onChange({ ...v, idle_days: Number(e.target.value) || 0 })}
          className="px-2 py-1.5 rounded border border-surface-border bg-surface-base text-sm text-text-base"
        />
      </label>
    </div>
  );
}

function ScanBudgetsField({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const v = (value as Partial<ScanBudgetsValue>) ?? {};
  return (
    <div className="grid grid-cols-3 gap-3">
      <label className="flex flex-col text-xs text-text-muted">
        <span className="mb-1">构成扫描单项目预算 (秒)</span>
        <input
          type="number"
          min={30}
          value={v.composition_walk_budget_sec ?? 600}
          onChange={(e) => onChange({ ...v, composition_walk_budget_sec: Number(e.target.value) || 0 })}
          className="px-2 py-1.5 rounded border border-surface-border bg-surface-base text-sm text-text-base"
        />
      </label>
      <label className="flex flex-col text-xs text-text-muted">
        <span className="mb-1">listdir 调用上限 (次)</span>
        <input
          type="number"
          min={1000}
          value={v.composition_max_rpc ?? 200000}
          onChange={(e) => onChange({ ...v, composition_max_rpc: Number(e.target.value) || 0 })}
          className="px-2 py-1.5 rounded border border-surface-border bg-surface-base text-sm text-text-base"
        />
      </label>
      <label className="flex flex-col text-xs text-text-muted">
        <span className="mb-1">快速扫描单项目预算 (秒)</span>
        <input
          type="number"
          min={10}
          value={v.indexer_per_project_budget_sec ?? 120}
          onChange={(e) => onChange({ ...v, indexer_per_project_budget_sec: Number(e.target.value) || 0 })}
          className="px-2 py-1.5 rounded border border-surface-border bg-surface-base text-sm text-text-base"
        />
      </label>
    </div>
  );
}

function NumberField({ value, onChange, min }: { value: unknown; onChange: (v: unknown) => void; min?: number }) {
  const n = typeof value === 'number' ? value : 0;
  return (
    <input
      type="number"
      min={min}
      value={n}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      className="w-32 px-2 py-1.5 rounded border border-surface-border bg-surface-base text-sm text-text-base"
    />
  );
}

function SelectField({ value, onChange, options }: { value: unknown; onChange: (v: unknown) => void; options: Array<{ value: string; label: string }> }) {
  const str = typeof value === 'string' ? value : options[0]?.value ?? '';
  return (
    <select
      value={str}
      onChange={(e) => onChange(e.target.value)}
      className="px-2 py-1.5 rounded border border-surface-border bg-surface-base text-sm text-text-base"
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>{opt.label}</option>
      ))}
    </select>
  );
}

function BoolField({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const b = Boolean(value);
  return (
    <label className="inline-flex items-center gap-2 cursor-pointer">
      <input type="checkbox" checked={b} onChange={(e) => onChange(e.target.checked)} />
      <span className="text-sm text-text-muted">{b ? '启用' : '关闭'}</span>
    </label>
  );
}
