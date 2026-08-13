/**
 * 职责: 单归档盘整理单元 —— 浅/深扫 + 多选 + 手动删/规则删/智能删 + 迁移 + 对齐，自管会话与轮询
 * 场景: DirScanHome 为每个启用归档盘渲染一个本组件；多盘并存、各自独立扫描会话/状态
 * 可替换性: 机制（扫描/删除/迁移/对齐 + 轮询）自洽；策略（迁移候选盘）由父注入，禁止盘内写死业务
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HardDrive,
  Loader2,
  Trash2,
  ArchiveX,
  FilterX,
  Sparkles,
  FolderInput,
  AlignLeft,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  dirScansApi,
  SalvageApiError,
  type ArchiveTarget,
} from '@/shared/api/salvage';
import type {
  DeleteMode,
  DeleteRuleSpec,
  DirNode,
  DirScanDepth,
  SalvageJob,
} from '@/shared/types/salvage';
import { ScavengeProjectCard } from '@/features/salvage/components/scavenge/ScavengeProjectCard';
import DirStructureDialog from '@/features/salvage/components/scavenge/DirStructureDialog';
import ConfirmDialog from '@/features/salvage/components/common/ConfirmDialog';
import RuleDeleteDialog from '@/features/salvage/components/scavenge/RuleDeleteDialog';
import MigrateDialog from '@/features/salvage/components/scavenge/MigrateDialog';
import { ProgressBar } from '@/shared/components/ProgressBar';
import { formatBytes } from '@/features/salvage/utils/format';
import { POLL_LIST_ACTIVE_MS } from '@/features/salvage/constants/polling';
import { TERMINAL_JOB_STATES, DEPTH_OPTIONS } from '@/features/salvage/constants/scavenge';

// 从 scavenge job 载荷取扫描根路径（rehydrate 时按盘匹配最近一次扫描）
function jobRootPath(job: SalvageJob): string | null {
  const payload = job.payload as { scavenge?: { root_path?: string } } | null;
  return payload?.scavenge?.root_path ?? null;
}

interface Props {
  /** 本盘 */
  target: ArchiveTarget;
  /** 迁移目标候选（父注入：全部启用盘排除自身） */
  migrateCandidates: ArchiveTarget[];
  /** 默认展开（首盘） */
  defaultExpanded?: boolean;
}

function describeError(err: unknown): string {
  if (err instanceof SalvageApiError) {
    return `[${err.status}] ${err.message}`;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

export default function DirScanPanel({ target, migrateCandidates, defaultExpanded = false }: Props) {
  const rootPath = target.path;

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [depth, setDepth] = useState<DirScanDepth>('shallow');
  const [scanJob, setScanJob] = useState<SalvageJob | null>(null);
  const [dirs, setDirs] = useState<DirNode[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // 进行中的副作用任务（删除/迁移/对齐共用一路轮询，互斥发起）
  const [actionJob, setActionJob] = useState<SalvageJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // 弹窗开关：手动删模式 / 规则删 / 智能删 / 迁移 / 查看结构
  const [pendingMode, setPendingMode] = useState<DeleteMode | null>(null);
  const [ruleOpen, setRuleOpen] = useState(false);
  const [smartOpen, setSmartOpen] = useState(false);
  const [migrateOpen, setMigrateOpen] = useState(false);
  const [inspectNode, setInspectNode] = useState<DirNode | null>(null);

  const scanPollRef = useRef<number | null>(null);
  const actionPollRef = useRef<number | null>(null);

  const stopScanPoll = useCallback(() => {
    if (scanPollRef.current !== null) {
      window.clearInterval(scanPollRef.current);
      scanPollRef.current = null;
    }
  }, []);

  const stopActionPoll = useCallback(() => {
    if (actionPollRef.current !== null) {
      window.clearInterval(actionPollRef.current);
      actionPollRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopScanPoll();
      stopActionPoll();
    };
  }, [stopScanPoll, stopActionPoll]);

  const loadDirs = useCallback(async (scanId: string) => {
    try {
      const res = await dirScansApi.listDirs(scanId);
      setDirs(res.items);
      setSelected(new Set());
    } catch (err) {
      setError(describeError(err));
    }
  }, []);

  // 持久化回灌：mount 时按本盘反查最近一次已完成扫描，回显结果（避免刷新即空白）
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await dirScansApi.list();
        if (cancelled) {
          return;
        }
        const mine = res.items
          .filter((j) => jobRootPath(j) === rootPath)
          .filter((j) => j.state === 'done' || j.state === 'partial')
          .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());
        const latest = mine[0];
        if (!latest) {
          return;
        }
        setScanJob(latest);
        if (latest.kind === 'shallow' || latest.kind === 'deep') {
          setDepth(latest.kind);
        }
        await loadDirs(latest.id);
      } catch (err) {
        // 回灌失败不致命：用户仍可手动重扫
        if (!cancelled) {
          console.error('[DirScanPanel.rehydrate] failed', err);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rootPath, loadDirs]);

  const startScan = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    setDirs([]);
    setSelected(new Set());
    setActionJob(null);
    stopScanPoll();
    try {
      const created = await dirScansApi.create({ root_path: rootPath, depth });
      setScanJob(created);
      scanPollRef.current = window.setInterval(() => {
        void (async () => {
          try {
            const j = await dirScansApi.get(created.id);
            setScanJob(j);
            if (TERMINAL_JOB_STATES.has(j.state)) {
              stopScanPoll();
              if (j.state === 'done' || j.state === 'partial') {
                void loadDirs(created.id);
              }
            }
          } catch (err) {
            stopScanPoll();
            setError(describeError(err));
          }
        })();
      }, POLL_LIST_ACTIVE_MS);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  }, [rootPath, depth, stopScanPoll, loadDirs]);

  const cancelScan = useCallback(async () => {
    if (!scanJob) {
      return;
    }
    try {
      await dirScansApi.cancel(scanJob.id);
    } catch (err) {
      setError(describeError(err));
    }
  }, [scanJob]);

  // 统一启动副作用任务轮询：删除/迁移/对齐完成后刷新目录树
  const trackAction = useCallback(
    (created: SalvageJob, scanId: string) => {
      setActionJob(created);
      stopActionPoll();
      actionPollRef.current = window.setInterval(() => {
        void (async () => {
          try {
            const j = await dirScansApi.get(created.id);
            setActionJob(j);
            if (TERMINAL_JOB_STATES.has(j.state)) {
              stopActionPoll();
              void loadDirs(scanId);
            }
          } catch (err) {
            stopActionPoll();
            setError(describeError(err));
          }
        })();
      }, POLL_LIST_ACTIVE_MS);
    },
    [stopActionPoll, loadDirs],
  );

  // 选择交互
  const toggle = useCallback((path: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }, []);

  // 卡片层 = 一级子目录（depth=1）；盘根(depth 0)不出卡，深层结构进弹窗看
  const cardNodes = useMemo(() => dirs.filter((d) => d.depth === 1), [dirs]);
  // 仅深扫有子树构成，浅扫卡片不可点开结构弹窗
  const canInspect = scanJob?.kind === 'deep';

  const toggleAll = useCallback(
    (checked: boolean) => {
      if (checked) {
        setSelected(new Set(cardNodes.map((d) => d.path)));
      } else {
        setSelected(new Set());
      }
    },
    [cardNodes],
  );

  const selectedDirs = useMemo(() => cardNodes.filter((d) => selected.has(d.path)), [cardNodes, selected]);
  const selectedBytes = useMemo(
    () => selectedDirs.reduce((sum, d) => sum + d.size_bytes, 0),
    [selectedDirs],
  );
  const permanentConfirmText = useMemo(() => {
    if (selectedDirs.length === 1) {
      return selectedDirs[0].name || selectedDirs[0].path;
    }
    return `永久删除 ${selectedDirs.length} 项`;
  }, [selectedDirs]);

  const scanning = scanJob !== null && !TERMINAL_JOB_STATES.has(scanJob.state);
  const acting = actionJob !== null && !TERMINAL_JOB_STATES.has(actionJob.state);
  const busy = scanning || acting;
  const canAct = selected.size > 0 && !busy;

  // 手动删通用入口（trash/permanent + 任意 targets）：卡片层与结构弹窗共用
  const runManualDelete = useCallback(
    async (mode: DeleteMode, targets: string[]) => {
      if (!scanJob || targets.length === 0) {
        return;
      }
      const scanId = scanJob.id;
      setError(null);
      try {
        const created = await dirScansApi.deleteDirs({ scan_id: scanId, mode, targets });
        trackAction(created, scanId);
      } catch (err) {
        setError(describeError(err));
      }
    },
    [scanJob, trackAction],
  );

  // 手动删（trash/permanent）：直接指定 targets
  const confirmManualDelete = useCallback(async () => {
    if (!pendingMode || selected.size === 0) {
      return;
    }
    const mode = pendingMode;
    const targetPaths = [...selected];
    setPendingMode(null);
    await runManualDelete(mode, targetPaths);
  }, [pendingMode, selected, runManualDelete]);

  // 规则删：表单收集 rule_spec，targets 由后端按结果集算
  const submitRuleDelete = useCallback(
    async (spec: DeleteRuleSpec) => {
      if (!scanJob) {
        return;
      }
      const scanId = scanJob.id;
      setRuleOpen(false);
      setError(null);
      try {
        const created = await dirScansApi.deleteDirs({ scan_id: scanId, mode: 'rule', rule_spec: spec });
        trackAction(created, scanId);
      } catch (err) {
        setError(describeError(err));
      }
    },
    [scanJob, trackAction],
  );

  // 智能删：一键，识别版本号/缓存目录，二次确认后发
  const confirmSmartDelete = useCallback(async () => {
    if (!scanJob) {
      return;
    }
    const scanId = scanJob.id;
    setSmartOpen(false);
    setError(null);
    try {
      const created = await dirScansApi.deleteDirs({ scan_id: scanId, mode: 'smart' });
      trackAction(created, scanId);
    } catch (err) {
      setError(describeError(err));
    }
  }, [scanJob, trackAction]);

  // 迁移：选中目录迁到目标归档根
  const submitMigrate = useCallback(
    async (targetRoot: string) => {
      if (!scanJob || selected.size === 0) {
        return;
      }
      const scanId = scanJob.id;
      const sources = [...selected];
      setMigrateOpen(false);
      setError(null);
      try {
        const created = await dirScansApi.migrate(scanId, { target_root: targetRoot, sources });
        trackAction(created, scanId);
      } catch (err) {
        setError(describeError(err));
      }
    },
    [scanJob, selected, trackAction],
  );

  // 对齐：按活动项目快照补齐；活动项目未收录 → 409 明确提示
  const runAlign = useCallback(async () => {
    if (!scanJob) {
      setError('请先扫描，再发起对齐');
      return;
    }
    const scanId = scanJob.id;
    setError(null);
    try {
      const created = await dirScansApi.align(scanId, {});
      trackAction(created, scanId);
    } catch (err) {
      if (err instanceof SalvageApiError && err.status === 409) {
        setError('对齐失败：活动项目尚未收录或无构成快照，请先在项目面板完成扫描收录');
        return;
      }
      setError(describeError(err));
    }
  }, [scanJob, trackAction]);

  const hasScanned = scanJob !== null;

  return (
    <div className="bg-surface-elevated rounded-xl border border-surface-border overflow-hidden">
      {/* 盘头：展开/折叠 + 容量概览 + 扫描控制 */}
      <div className="px-4 py-3 flex items-center gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 min-w-0 text-left hover:opacity-80"
        >
          {expanded ? (
            <ChevronDown size={16} className="text-text-muted shrink-0" />
          ) : (
            <ChevronRight size={16} className="text-text-muted shrink-0" />
          )}
          <HardDrive size={16} className="text-text-muted shrink-0" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-text-base truncate">
              {target.label || target.path}
            </span>
            <span className="block text-[11px] text-text-muted font-mono truncate">{target.path}</span>
          </span>
        </button>

        {typeof target.free_bytes === 'number' && typeof target.total_bytes === 'number' && (
          <span className="text-[11px] text-text-muted font-mono">
            剩余 {formatBytes(target.free_bytes)} / {formatBytes(target.total_bytes)}
          </span>
        )}

        <div className="ml-auto flex items-center gap-2">
          {scanning && (
            <button
              type="button"
              onClick={() => void cancelScan()}
              className="px-3 py-1.5 rounded-lg text-xs border border-surface-border text-text-secondary hover:bg-surface-base"
            >
              取消
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              void startScan();
            }}
            disabled={submitting || busy}
            className="px-3 py-1.5 rounded-lg bg-warning text-text-inverse text-xs font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            {scanning ? (
              <>
                <Loader2 size={12} className="animate-spin" /> 扫描中
              </>
            ) : (
              '开始扫描'
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-surface-border p-4 flex flex-col gap-3">
          {/* 深度切换 */}
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1 bg-surface-base rounded-lg p-1">
              {DEPTH_OPTIONS.map((opt) => {
                const active = depth === opt.value;
                let cls =
                  'px-3 py-1.5 rounded-md text-xs font-medium text-text-muted hover:bg-surface-elevated';
                if (active) {
                  cls = 'px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-text-inverse';
                }
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDepth(opt.value)}
                    title={opt.hint}
                    className={cls}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] text-text-muted">
              {DEPTH_OPTIONS.find((o) => o.value === depth)?.hint}
            </span>
          </div>

          {/* 错误 */}
          {error && (
            <div className="px-3 py-2 rounded-lg border border-danger/40 bg-danger/10 text-danger text-xs">
              {error}
            </div>
          )}

          {/* 扫描进度（正式进度条，对齐活动面板表现） */}
          {scanning && scanJob && (
            <div className="px-3 py-2.5 rounded-lg border border-surface-border bg-surface-base">
              <ProgressBar
                percent={scanJob.progress_percent}
                indeterminate={scanJob.units_total === undefined || scanJob.units_total === null}
                animated
                showPercent
                label={scanJob.progress_message ?? `已扫 ${scanJob.units_done} 个目录`}
              />
            </div>
          )}

          {/* 副作用任务进度（删除/迁移/对齐） */}
          {acting && actionJob && (
            <div className="px-3 py-2.5 rounded-lg border border-primary/40 bg-primary/5">
              <ProgressBar
                percent={actionJob.progress_percent}
                indeterminate={actionJob.units_total === undefined || actionJob.units_total === null}
                animated
                showPercent
                label={actionJob.progress_message ?? '处理中...'}
              />
            </div>
          )}

          {/* 全盘级动作：智能删 + 对齐（不依赖选中） */}
          {hasScanned && cardNodes.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setSmartOpen(true)}
                disabled={busy}
                className="px-3 py-1.5 rounded-lg text-xs border border-primary/40 text-primary hover:bg-primary/5 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                <Sparkles size={13} /> 智能删除
              </button>
              <button
                type="button"
                onClick={() => void runAlign()}
                disabled={busy}
                className="px-3 py-1.5 rounded-lg text-xs border border-surface-border text-text-secondary hover:bg-surface-base disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                <AlignLeft size={13} /> 扫描对齐
              </button>
            </div>
          )}

          {/* 选中动作区 */}
          {cardNodes.length > 0 && selected.size > 0 && (
            <div className="px-3 py-2.5 rounded-lg border border-warning/40 bg-warning/5 text-sm flex items-center gap-3 flex-wrap">
              <span className="text-text-secondary">
                已选 <span className="font-semibold text-text-base">{selected.size}</span> 个 · 共{' '}
                <span className="font-semibold text-text-base font-mono">
                  {formatBytes(selectedBytes)}
                </span>
              </span>
              <div className="ml-auto flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setMigrateOpen(true)}
                  disabled={!canAct}
                  className="px-3 py-1.5 rounded-lg text-xs border border-surface-border text-text-secondary hover:bg-surface-base disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <FolderInput size={13} /> 迁移
                </button>
                <button
                  type="button"
                  onClick={() => setRuleOpen(true)}
                  disabled={busy}
                  className="px-3 py-1.5 rounded-lg text-xs border border-surface-border text-text-secondary hover:bg-surface-base disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <FilterX size={13} /> 规则删除
                </button>
                <button
                  type="button"
                  onClick={() => setPendingMode('trash')}
                  disabled={!canAct}
                  className="px-3 py-1.5 rounded-lg text-xs border border-surface-border text-text-secondary hover:bg-surface-base disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <Trash2 size={13} /> 移入回收站
                </button>
                <button
                  type="button"
                  onClick={() => setPendingMode('permanent')}
                  disabled={!canAct}
                  className="px-3 py-1.5 rounded-lg text-xs bg-danger text-text-inverse hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <ArchiveX size={13} /> 永久删除
                </button>
              </div>
            </div>
          )}

          {/* 结果：一级子目录卡片网格（深扫卡可点开看结构，浅扫不可） */}
          {hasScanned && cardNodes.length > 0 && (
            <>
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>
                  共 {cardNodes.length} 个一级目录
                  {canInspect ? '（点卡片查看结构下钻）' : '（浅扫无结构，深扫后可查看下钻）'}
                </span>
                <button
                  type="button"
                  onClick={() => toggleAll(selected.size !== cardNodes.length)}
                  className="px-2 py-1 rounded-md border border-surface-border hover:bg-surface-base transition-colors"
                >
                  {selected.size === cardNodes.length ? '取消全选' : '全选'}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {cardNodes.map((node) => (
                  <ScavengeProjectCard
                    key={node.id}
                    node={node}
                    selected={selected.has(node.path)}
                    onToggle={toggle}
                    canInspect={!!canInspect}
                    onInspect={setInspectNode}
                  />
                ))}
              </div>
            </>
          )}

          {/* 扫描完成但无一级目录 */}
          {hasScanned && !scanning && cardNodes.length === 0 && (
            <div className="text-center py-10 text-text-muted text-xs">该盘下无一级子目录</div>
          )}
        </div>
      )}

      {/* 结构查看弹窗：从全量结果切子树，下钻 + 手动删深层目录 */}
      <DirStructureDialog
        node={inspectNode}
        allDirs={dirs}
        onDelete={(mode, targets) => void runManualDelete(mode, targets)}
        deleting={acting}
        actionJob={actionJob}
        onClose={() => setInspectNode(null)}
      />

      {/* 软删确认 */}
      <ConfirmDialog
        open={pendingMode === 'trash'}
        tone="danger"
        title="移入回收站"
        description={`将选中的 ${selected.size} 个目录（共 ${formatBytes(selectedBytes)}）移入该归档盘回收站，可后续手动恢复或彻底清理。`}
        confirmLabel="移入回收站"
        onConfirm={() => void confirmManualDelete()}
        onClose={() => setPendingMode(null)}
      />

      {/* 永久删确认：需输入确认词 */}
      <ConfirmDialog
        open={pendingMode === 'permanent'}
        tone="danger"
        title="永久删除"
        description={`将永久删除选中的 ${selected.size} 个目录（共 ${formatBytes(selectedBytes)}），不可恢复。`}
        requireText={permanentConfirmText}
        requireHint={`请输入「${permanentConfirmText}」以确认`}
        confirmLabel="永久删除"
        onConfirm={() => void confirmManualDelete()}
        onClose={() => setPendingMode(null)}
      />

      {/* 智能删确认 */}
      <ConfirmDialog
        open={smartOpen}
        tone="danger"
        title="智能删除"
        description="自动识别版本号目录 / 缓存目录并清理（命中走软删可恢复）。删除范围由后端按本次扫描结果集判定，执行前请确认。"
        requireText="智能删除"
        requireHint="请输入「智能删除」以确认"
        confirmLabel="执行智能删除"
        onConfirm={() => void confirmSmartDelete()}
        onClose={() => setSmartOpen(false)}
      />

      {/* 规则删除表单 */}
      <RuleDeleteDialog
        open={ruleOpen}
        rootPath={rootPath}
        submitting={acting}
        onSubmit={(spec) => void submitRuleDelete(spec)}
        onClose={() => setRuleOpen(false)}
      />

      {/* 迁移 */}
      <MigrateDialog
        open={migrateOpen}
        sourceCount={selected.size}
        sourceBytes={selectedBytes}
        candidates={migrateCandidates}
        submitting={acting}
        onSubmit={(targetRoot) => void submitMigrate(targetRoot)}
        onClose={() => setMigrateOpen(false)}
      />
    </div>
  );
}
