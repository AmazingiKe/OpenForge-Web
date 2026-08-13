/**
 * 职责: 项目雷达首页 —— 顶部统计 + 筛选 + 项目卡片网格
 * 场景: 主入口；用户的第一屏
 * 可替换性: 数据走 useRadar() / salvage_service REST；mock 已废弃
 */
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, RefreshCw, Activity, AlertTriangle, ScanSearch, Zap } from "lucide-react";
import { ProjectCard } from "@/features/salvage/components/radar/ProjectCard";
import { ArchiveDialog } from "@/features/salvage/components/archive/ArchiveDialog";
import ConfirmDialog from "@/features/salvage/components/common/ConfirmDialog";
import type { ProjectEntry, LiveStatus } from "@/features/salvage/types/project";
import { formatBytes } from "@/features/salvage/utils/format";
import { useRadar } from "@/features/salvage/providers/RadarProvider";
import { useArchive } from "@/features/salvage/providers/ArchiveProvider";
import { projectsApi, compositionApi, excludedNamesApi, SalvageApiError, type SalvageJob } from "@/shared/api/salvage";
import type { ArchiveTarget } from "@/shared/api/salvage/archiveTargets";
import { COMPOSITION_SCAN_SHALLOW, COMPOSITION_SCAN_DEEP } from "@/shared/constants/salvage";
import { HostMetricsBanner, type HostMetrics } from "@/features/salvage/components/radar/HostMetricsBanner";
import { useHostMetrics } from "@/features/salvage/hooks/useHostMetrics";
import { useJobProgress } from "@/features/salvage/hooks/useJobProgress";
import { ProgressBar } from "@/shared/components/ProgressBar";
import { useToast } from "@/shared/components/Toast";

// 首屏占位（SSE 首帧到达前显示；首帧到达即被覆盖）
const HOST_METRICS_FALLBACK: HostMetrics = {
  host: "loading...",
  cpu: { usagePercent: 0, temperatureC: 0, cores: 0, threads: 0, model: "—" },
  memory: { totalBytes: 0, freeBytes: 0, zfsCacheBytes: 0, servicesBytes: 0 },
  pool: { name: "—", usedPercent: 0, freeBytes: 0, totalBytes: 0, diskCount: 0, online: false },
  network: { iface: "—", rxBps: 0, txBps: 0, linkUp: false, rxHistory: [], txHistory: [] },
};

type LiveFilter = "all" | LiveStatus;

const LIVE_OPTIONS: { value: LiveFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "in_use", label: "占用中" },
  { value: "active", label: "活跃" },
  { value: "observing", label: "观察" },
  { value: "idle", label: "闲置" },
];

export default function ProjectRadar() {
  const navigate = useNavigate();
  const { projects, loading, error, refreshProjects } = useRadar();
  const { createJob } = useArchive();
  const toast = useToast();
  const { metrics: hostMetrics, connected: hostConnected } = useHostMetrics(HOST_METRICS_FALLBACK);
  const [liveFilter, setLiveFilter] = useState<LiveFilter>("all");
  const [search, setSearch] = useState("");
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [compScanAll, setCompScanAll] = useState(false);
  const [compScanMsg, setCompScanMsg] = useState<string | null>(null);
  // 归档内联弹窗：选中项目即打开 ArchiveDialog（替代旧的 /salvage/archive 路由跳转）
  const [archiveProject, setArchiveProject] = useState<ProjectEntry | null>(null);
  // 删除活动项目（回收站）：确认框目标
  const [deleteTarget, setDeleteTarget] = useState<ProjectEntry | null>(null);

  // 扫描任务进度（DB Pull 架构）
  const { job: scanJob, isDead, isRunning, percentLabel, refresh: refreshJob } = useJobProgress("scan");
  // 全局构成扫描伞任务进度（composition lane 全局行：不带 projectId 即伞行）
  const {
    job: compAllJob,
    isDead: compAllDead,
    isRunning: compAllRunning,
    percentLabel: compAllPercentLabel,
    refresh: refreshCompAllJob,
  } = useJobProgress("composition");

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (liveFilter !== "all" && p.live_status !== liveFilter) return false;
      if (search && !p.code.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [projects, liveFilter, search]);

  const stats = useMemo(() => {
    const total = projects.length;
    const totalBytes = projects.reduce((s, p) => s + p.size_bytes, 0);
    const inUse = projects.filter((p) => p.live_status === "in_use").length;
    const idle = projects.filter((p) => p.live_status === "idle").length;
    return { total, totalBytes, inUse, idle };
  }, [projects]);

  // 触发后端 Indexer 全量扫描；完成后刷新列表
  const handleRescan = useCallback(async (): Promise<void> => {
    if (isRunning) {
      return;
    }
    setConflictMsg(null);
    try {
      await projectsApi.triggerScan();
      // 202 立即返回；进度交给 useJobProgress 轮询 latest 拉
      // 主动 refresh 一次让按钮立刻切换到 "扫描中"
      await refreshJob();
      // 项目列表的实际数据由后台 indexer Upsert，扫完后再刷一次
      await refreshProjects();
    } catch (err) {
      // 409 = 单例锁已被占用；提示用户
      if (err instanceof SalvageApiError && err.status === 409) {
        setConflictMsg("已有扫描任务正在运行，请等待当前任务完成");
        await refreshJob();
        return;
      }
      console.error("[ProjectRadar.handleRescan] failed", err);
    }
  }, [isRunning, refreshJob, refreshProjects]);

  // 归档动作内联：打开 ArchiveDialog（不再跳独立面板）
  const handleArchive = useCallback((p: ProjectEntry): void => {
    setArchiveProject(p);
  }, []);

  // 弹窗确认归档：选定归档盘 → createJob → 就地 toast 反馈
  const handleArchiveConfirm = useCallback(
    async (target: ArchiveTarget): Promise<void> => {
      if (!archiveProject) {
        return;
      }
      try {
        await createJob({
          project_id: archiveProject.id,
          source_path: archiveProject.path,
          target_root: target.path,
        });
        toast.success(`已发起归档「${archiveProject.code}」→ ${target.label || target.path}`);
        setArchiveProject(null);
        // 归档创建后项目阶段会变化，刷新雷达列表
        await refreshProjects();
      } catch (err) {
        // 抛回给 ArchiveDialog 内部 submitError 展示，同时 toast 提示
        toast.error("发起归档失败，请重试");
        throw err;
      }
    },
    [archiveProject, createJob, toast, refreshProjects],
  );

  // 强制锁定 / 解锁（manual lane）：按 is_locked 决定方向，成功后刷新列表回显锁态
  const handleToggleLock = useCallback(
    async (p: ProjectEntry): Promise<void> => {
      try {
        if (p.is_locked) {
          await projectsApi.unlockProject(p.id);
          toast.success(`已解除「${p.code}」的强制锁定`);
        } else {
          await projectsApi.lockProject(p.id);
          toast.success(`已强制锁定「${p.code}」`);
        }
        await refreshProjects();
      } catch (err) {
        if (err instanceof SalvageApiError && err.status === 409) {
          toast.info(`「${p.code}」已被锁定`);
          await refreshProjects();
          return;
        }
        toast.error("锁定操作失败，请重试");
        console.error("[ProjectRadar.handleToggleLock] failed", err);
      }
    },
    [toast, refreshProjects],
  );

  const handleOpen = (p: ProjectEntry) => navigate(`/salvage/projects/${p.id}`);

  // 触发单项目构成扫描后直接进详情页看实时进度；kind 由卡片注入
  const handleScanComposition = useCallback(
    async (p: ProjectEntry, kind: "shallow" | "deep"): Promise<void> => {
      try {
        await compositionApi.scan(p.id, kind);
      } catch (err) {
        // 409 = 已在扫描，进详情页看进度即可；其余错误留在当前页并明确提示
        if (!(err instanceof SalvageApiError && err.status === 409)) {
          console.error("[ProjectRadar.handleScanComposition] failed", err);
          toast.error(`「${p.code}」构成扫描启动失败，请重试`);
          return;
        }
      }
      navigate(`/salvage/projects/${p.id}`);
    },
    [navigate, toast],
  );

  // 标记为非项目：把该文件夹名加入黑名单 → 雷达列表立即隐藏（可逆，不删数据）
  const handleMarkNonProject = useCallback(
    async (p: ProjectEntry): Promise<void> => {
      if (!confirm(`确认把「${p.code}」标记为非项目？\n它将从雷达隐藏，扫描不再收录（可在设置页移出黑名单恢复）。`)) {
        return;
      }
      try {
        await excludedNamesApi.create(p.code, "雷达卡片标记");
        await refreshProjects();
      } catch (err) {
        if (err instanceof SalvageApiError && err.status === 409) {
          await refreshProjects(); // 已在黑名单，刷新即可
          return;
        }
        console.error("[ProjectRadar.handleMarkNonProject] failed", err);
      }
    },
    [refreshProjects],
  );

  // 删除活动项目：移入活动根回收站；后端五道护栏（深扫凭证/锁定/使用中/确认名/项目锁）
  const confirmDeleteProject = useCallback(async (): Promise<void> => {
    if (!deleteTarget) {
      return;
    }
    const p = deleteTarget;
    setDeleteTarget(null);
    try {
      await projectsApi.deleteProject(p.id, p.code);
      toast.success(`「${p.code}」已移入回收站`);
      await refreshProjects();
    } catch (err) {
      if (err instanceof SalvageApiError && err.status === 409) {
        if (err.message.includes("deep_scan_required")) {
          toast.error(`「${p.code}」需先完成深度扫描（且晚于最后修改）才能删除`);
        } else if (err.message.includes("project_in_use")) {
          toast.error(`「${p.code}」正在使用中，不能删除`);
        } else if (err.message.includes("project_locked")) {
          toast.error(`「${p.code}」已被强制锁定，请先解锁`);
        } else {
          toast.error(`「${p.code}」删除被拒绝：${err.message}`);
        }
        return;
      }
      console.error("[ProjectRadar.confirmDeleteProject] failed", err);
      toast.error(`「${p.code}」删除失败，请重试`);
    }
  }, [deleteTarget, toast, refreshProjects]);

  // 全局构成扫描（顺序逐项目，后台跑；仅给即时反馈，不阻塞页面）
  // kind: shallow 快速估算 / deep 全量递归
  const handleScanAllComposition = useCallback(async (
    kind: "shallow" | "deep",
  ): Promise<void> => {
    if (compScanAll || compAllRunning) {
      return;
    }
    setCompScanMsg(null);
    setCompScanAll(true);
    try {
      await compositionApi.scanAll(kind);
      // 202 后立即拉一次伞行，让按钮/进度条马上进入运行态
      await refreshCompAllJob();
    } catch (err) {
      if (err instanceof SalvageApiError && err.status === 409) {
        setCompScanMsg("已有全局构成扫描在运行");
      } else if (err instanceof SalvageApiError && err.status === 503) {
        setCompScanMsg("构成扫描未启用（TrueNAS 未配置）");
      } else {
        setCompScanMsg("启动全局构成扫描失败");
      }
    } finally {
      setCompScanAll(false);
    }
  }, [compScanAll, compAllRunning, refreshCompAllJob]);

  return (
    <div className="p-6 max-w-[1600px] mx-auto">
      {/* 主机实时监控横幅 —— 数据走 salvage_service SSE host-metrics 频道（每 2s 推一次） */}
      <HostMetricsBanner metrics={hostMetrics} connected={hostConnected} />

      {/* 标题区 */}
      <div className="mb-6 flex items-end justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-text-base mb-1">活动项目</h1>
          <p className="text-sm text-text-muted">
            统一视图 · 实时监测所有制作盘中的所有
          </p>
        </div>
        {/* 扫描动作分两组：
            快速扫描 = 盘符级列项目（大小 + 时间，triggerScan / 全局 composition shallow）
            深度扫描 = 全量递归构成分析（composition deep） */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => { void handleRescan(); }}
            disabled={isRunning || loading}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary text-text-inverse text-sm hover:bg-primary-dark transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            title="快速扫描：盘符级列出所有项目（大小 + 时间），不做构成分析"
          >
            <RefreshCw size={14} className={isRunning ? "animate-spin" : ""} />
            {isRunning ? "快速扫描中..." : "快速扫描"}
          </button>
          <button
            onClick={() => { void handleScanAllComposition(COMPOSITION_SCAN_SHALLOW); }}
            disabled={compScanAll || compAllRunning}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-surface-border bg-surface-elevated text-text-base text-sm hover:border-primary-light transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            title="全局快速构成：遍历所有项目，仅做一层构成浅扫（后台逐项目）"
          >
            <Zap size={14} className={compScanAll || compAllRunning ? "animate-pulse" : ""} />
            全局快速构成
          </button>
          <button
            onClick={() => { void handleScanAllComposition(COMPOSITION_SCAN_DEEP); }}
            disabled={compScanAll || compAllRunning}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-surface-border bg-surface-elevated text-text-base text-sm hover:border-primary-light transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            title="深度扫描：遍历所有项目，全量递归分析构成（后台逐项目）"
          >
            <ScanSearch size={14} className={compScanAll || compAllRunning ? "animate-pulse" : ""} />
            全局深度扫描
          </button>
        </div>
      </div>

      {compScanMsg && (
        <div className="mb-4 px-4 py-3 rounded-lg border border-primary-light bg-primary-pale/40 text-primary text-sm flex items-center gap-2">
          <ScanSearch size={14} /> {compScanMsg}
        </div>
      )}

      {/* 扫描进度（仅扫描中 / 疑似挂起时可见） */}
      <ScanProgressBanner
        job={scanJob}
        isDead={isDead}
        isRunning={isRunning}
        percentLabel={percentLabel}
      />

      {/* 全局构成扫描伞任务进度（仅运行中 / 疑似挂起时可见，空闲不占位） */}
      <ScanProgressBanner
        job={compAllJob}
        isDead={compAllDead}
        isRunning={compAllRunning}
        percentLabel={compAllPercentLabel}
        title="全局构成扫描"
        showIdleSummary={false}
      />

      {conflictMsg && (
        <div className="mb-4 px-4 py-3 rounded-lg border border-warning/40 bg-warning-light text-warning text-sm flex items-center gap-2">
          <AlertTriangle size={14} /> {conflictMsg}
        </div>
      )}

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg border border-danger/40 bg-danger/10 text-danger text-sm">
          项目数据拉取失败：{error}
        </div>
      )}

      {/* 统计卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <StatCard label="总项目" value={stats.total} accent="primary" />
        <StatCard label="总占用" value={formatBytes(stats.totalBytes)} accent="primary" />
        <StatCard label="占用中" value={stats.inUse} accent="danger" />
        <StatCard label="闲置" value={stats.idle} accent="muted" />
      </div>

      {/* 筛选栏 */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="按 code 搜索..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-surface-border bg-surface-elevated focus:outline-none focus:border-primary transition-colors"
          />
        </div>
        <FilterPills<LiveFilter> value={liveFilter} onChange={setLiveFilter} options={LIVE_OPTIONS} />
        <div className="ml-auto text-xs text-text-muted flex items-center gap-1.5">
          <Activity size={12} /> 显示 {filtered.length} / {projects.length}
        </div>
      </div>

      {/* 项目卡片网格 */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
        {filtered.map((p) => (
          <ProjectCard
            key={p.id}
            project={p}
            onArchive={handleArchive}
            onOpen={handleOpen}
            onScanComposition={handleScanComposition}
            onMarkNonProject={handleMarkNonProject}
            onToggleLock={handleToggleLock}
            onDelete={setDeleteTarget}
          />
        ))}
      </div>

      {/* 删除活动项目确认：需输入项目 code 防呆；实际护栏在后端 */}
      <ConfirmDialog
        open={deleteTarget !== null}
        tone="danger"
        title="删除活动项目?"
        description={
          deleteTarget
            ? `将把「${deleteTarget.code}」（${formatBytes(deleteTarget.size_bytes)} · ${deleteTarget.file_count.toLocaleString()} 个文件）移入活动盘回收站 .salvage_trash，可手动恢复。要求项目已完成深度扫描。`
            : undefined
        }
        requireText={deleteTarget ? deleteTarget.code : ""}
        requireHint={deleteTarget ? `请输入「${deleteTarget.code}」以确认` : undefined}
        confirmLabel="移入回收站"
        onConfirm={() => void confirmDeleteProject()}
        onClose={() => setDeleteTarget(null)}
      />

      {/* 归档内联弹窗：project 非空即渲染；确认走 handleArchiveConfirm */}
      <ArchiveDialog
        project={archiveProject}
        onClose={() => setArchiveProject(null)}
        onConfirm={handleArchiveConfirm}
      />

      {filtered.length === 0 && !loading && (
        <div className="text-center py-16 text-text-muted text-sm">
          没有匹配的项目
        </div>
      )}

      {loading && projects.length === 0 && (
        <div className="text-center py-16 text-text-muted text-sm">
          正在加载项目数据...
        </div>
      )}
    </div>
  );
}

// 扫描进度横条：running / dead 时显示；空闲时显示"上次扫描"摘要
// title 注入任务名文案；showIdleSummary=false 时空闲态完全不渲染（伞任务用）
function ScanProgressBanner(props: {
  job: SalvageJob | null;
  isDead: boolean;
  isRunning: boolean;
  percentLabel: string;
  title?: string;
  showIdleSummary?: boolean;
}) {
  const { job, isDead, isRunning, percentLabel, title = "扫描", showIdleSummary = true } = props;

  if (!job) {
    return null;
  }

  // 空闲态：显示上次扫描摘要（不抢主视觉）
  if (!isRunning) {
    if (!showIdleSummary) {
      return null;
    }
    const stateLabel: Record<string, string> = {
      done: `${title}完成`,
      partial: `${title}提前结束`,
      failed: `${title}失败`,
      dead: `${title}超时挂起`,
      cancelled: `${title}已取消`,
    };
    const finishedAgo = formatRelativeTime(job.finished_at ?? job.updated_at);
    let stateText = stateLabel[job.state];
    if (stateText === undefined) {
      stateText = job.state;
    }
    return (
      <div className="mb-4 px-4 py-2 rounded-lg bg-surface-elevated border border-surface-border text-xs text-text-muted flex items-center justify-between flex-wrap gap-2">
        <span>
          {stateText} · {finishedAgo} · {job.units_done} {job.unit_label}
        </span>
      </div>
    );
  }

  // 运行中 / 疑似挂起
  let variant: "danger" | "primary" = "primary";
  if (isDead) {
    variant = "danger";
  }
  const indeterminate = job.units_total === undefined || job.units_total === null;
  let headline = `${title}中`;
  if (isDead) {
    headline = `${title}已无心跳，疑似挂起`;
  } else if (indeterminate) {
    headline = "Phase 1 · 清点中...";
  }

  return (
    <div className="mb-4 px-4 py-3 rounded-lg bg-surface-elevated border border-surface-border">
      <div className="flex items-center justify-between mb-1.5 text-sm">
        <span className={`font-medium ${isDead ? "text-danger" : "text-text-base"}`}>
          {isDead && <AlertTriangle size={14} className="inline mr-1 -mt-0.5" />}
          {headline}
        </span>
        <span className="text-xs text-text-muted tabular-nums">{percentLabel}</span>
      </div>
      <ProgressBar
        percent={job.progress_percent}
        variant={variant}
        animated={isRunning && !isDead}
        indeterminate={indeterminate && !isDead}
        showPercent
      />
      {job.progress_current && !isDead && (
        <div className="mt-1.5 text-xs text-text-muted truncate">
          当前: {job.progress_current}{job.progress_message ? ` · ${job.progress_message}` : ""}
        </div>
      )}
    </div>
  );
}

// 极简相对时间："3 分钟前" / "刚刚"；非业务核心，本地实现避免依赖
function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 10) {
    return "刚刚";
  }
  if (seconds < 60) {
    return `${seconds} 秒前`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes} 分钟前`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} 小时前`;
  }
  const days = Math.floor(hours / 24);
  return `${days} 天前`;
}

function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string | number;
  accent: "primary" | "danger" | "warning" | "muted";
}) {
  const accentClass: Record<typeof accent, string> = {
    primary: "text-primary",
    danger: "text-danger",
    warning: "text-warning",
    muted: "text-text-muted",
  };
  return (
    <div className="bg-surface-elevated rounded-lg border border-surface-border px-4 py-3">
      <div className="text-[10px] uppercase text-text-muted mb-1">{label}</div>
      <div className={`text-lg font-bold ${accentClass[accent]}`}>{value}</div>
    </div>
  );
}

function FilterPills<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-surface-elevated border border-surface-border">
      {options.map((opt) => (
        <button
          key={opt.value}
          onClick={() => onChange(opt.value)}
          className={`text-xs px-2.5 py-1 rounded-md transition-all ${
            value === opt.value
              ? "bg-primary text-text-inverse"
              : "text-text-muted hover:text-text-base"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
