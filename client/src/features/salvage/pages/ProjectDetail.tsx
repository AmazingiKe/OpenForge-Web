/**
 * 职责: 项目详情页 —— 展示单项目「构成」四维度 + 手动触发构成扫描（SSE 实时进度）
 * 场景: 雷达卡片点开（/salvage/projects/:projectId）；首个真正消费 composition API 的页面
 * 可替换性: 数据走 projectsApi / compositionApi；图表交给 CompositionCharts；进度走 salvageSse
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  HardDrive,
  Files,
  FolderTree,
  RefreshCw,
  AlertTriangle,
  ScanSearch,
  Zap,
  XCircle,
} from "lucide-react";
import type { ProjectEntry, ProjectComposition } from "@/shared/types/salvage";
import {
  projectsApi,
  compositionApi,
  jobsApi,
  salvageSse,
  SalvageApiError,
  type CompositionScanKind,
  type SalvageEvent,
  type Unsubscribe,
} from "@/shared/api/salvage";
import {
  LiveStatusBadge,
  SalvageStageBadge,
} from "@/features/salvage/components/common/StatusBadge";
import { formatBytes, formatRelative } from "@/features/salvage/utils/format";
import { CompositionCharts } from "@/features/salvage/components/radar/CompositionCharts";

interface ScanProgress {
  files: number;
  dirs: number;
}

export default function ProjectDetail() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();

  const [project, setProject] = useState<ProjectEntry | null>(null);
  const [composition, setComposition] = useState<ProjectComposition | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  // 拉项目基础信息 + 构成（构成可能为 null = 从未扫描）
  const load = useCallback(async (): Promise<void> => {
    if (!projectId) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [proj, comp] = await Promise.all([
        projectsApi.get(projectId),
        compositionApi.get(projectId),
      ]);
      setProject(proj);
      setComposition(comp);
    } catch (err) {
      console.error("[ProjectDetail.load] failed", err);
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  // 仅刷新构成（扫描完成后调用，不闪整页）
  const reloadComposition = useCallback(async (): Promise<void> => {
    if (!projectId) {
      return;
    }
    try {
      const comp = await compositionApi.get(projectId);
      setComposition(comp);
    } catch (err) {
      console.error("[ProjectDetail.reloadComposition] failed", err);
    }
  }, [projectId]);

  // SSE：订阅 radar lane，过滤本项目的 composition 事件驱动进度
  const reloadRef = useRef(reloadComposition);
  reloadRef.current = reloadComposition;
  useEffect(() => {
    if (!projectId) {
      return;
    }
    const unsub: Unsubscribe = salvageSse.subscribeProjects((evt: SalvageEvent) => {
      const pid = evt.payload?.["project_id"];
      if (pid !== projectId) {
        return;
      }
      switch (evt.type) {
        case "composition_started":
          setScanning(true);
          setScanError(null);
          setProgress({ files: 0, dirs: 0 });
          break;
        case "composition_progress":
          setProgress({
            files: Number(evt.payload?.["files"] ?? 0),
            dirs: Number(evt.payload?.["dirs"] ?? 0),
          });
          break;
        case "composition_done":
          setScanning(false);
          setProgress(null);
          void reloadRef.current();
          break;
        case "composition_failed":
          setScanning(false);
          setProgress(null);
          setScanError(String(evt.payload?.["error"] ?? "扫描失败"));
          break;
        default:
          break;
      }
    });
    return unsub;
  }, [projectId]);

  // kind: shallow 快速估算 / deep 全量递归
  const handleScan = useCallback(async (kind: CompositionScanKind): Promise<void> => {
    if (!projectId || scanning) {
      return;
    }
    setScanError(null);
    setScanning(true);
    setProgress({ files: 0, dirs: 0 });
    try {
      await compositionApi.scan(projectId, kind);
      // 进度与完成由 SSE 驱动
    } catch (err) {
      if (err instanceof SalvageApiError && err.status === 409) {
        // 已在跑：保持 scanning，等 SSE
        return;
      }
      setScanning(false);
      setProgress(null);
      setScanError(err instanceof Error ? err.message : "触发扫描失败");
    }
  }, [projectId, scanning]);

  // 取消当前构成扫描：先查 composition lane 该项目的进行中任务，再取消
  const [cancelling, setCancelling] = useState(false);
  const handleCancelScan = useCallback(async (): Promise<void> => {
    if (!projectId || cancelling) {
      return;
    }
    setCancelling(true);
    setScanError(null);
    try {
      const current = await jobsApi.getCurrentJob("composition", projectId);
      if (!current) {
        // 已无进行中任务（可能刚结束）：复位扫描态，等 SSE 收尾
        setScanning(false);
        return;
      }
      await jobsApi.cancelJob(current.id);
      // 终态切换交给 SSE composition_failed/done；这里仅复位按钮
      setScanning(false);
      setProgress(null);
    } catch (err) {
      // 409 = 任务已终结，无需取消
      if (err instanceof SalvageApiError && err.status === 409) {
        setScanning(false);
        return;
      }
      setScanError(err instanceof Error ? err.message : "取消任务失败");
    } finally {
      setCancelling(false);
    }
  }, [projectId, cancelling]);

  return (
    <div className="p-6 max-w-[1400px] mx-auto">
      {/* 顶部：返回 + 标题 + 扫描按钮 */}
      <div className="flex items-start justify-between gap-4 mb-5 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <button
            onClick={() => navigate(-1)}
            className="mt-1 p-1.5 rounded-lg text-text-muted hover:text-text-base hover:bg-surface-base transition-colors"
            title="返回"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-text-base truncate">
              {project?.code ?? projectId}
            </h1>
            {project && (
              <div className="text-[11px] font-mono text-text-muted truncate" title={project.path}>
                {project.path}
              </div>
            )}
            {project && (
              <div className="flex items-center gap-1.5 mt-2">
                <LiveStatusBadge status={project.live_status} />
                <SalvageStageBadge stage={project.salvage_stage} />
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => { void handleScan("shallow"); }}
            disabled={scanning}
            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-surface-border bg-surface-elevated text-text-base text-sm hover:border-primary-light transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            title="快速扫描（一层估算）"
          >
            <Zap size={14} />
            快速扫描
          </button>
          <button
            onClick={() => { void handleScan("deep"); }}
            disabled={scanning}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-text-inverse text-sm hover:bg-primary-dark transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            title="深度组成扫描（全量递归）"
          >
            {scanning ? <RefreshCw size={14} className="animate-spin" /> : <ScanSearch size={14} />}
            {scanning ? "扫描中..." : composition ? "深度组成扫描" : "深度组成扫描"}
          </button>
        </div>
      </div>

      {/* 扫描进度 / 错误；进行中提供取消入口 */}
      {scanning && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-surface-elevated border border-surface-border text-sm flex items-center gap-3">
          <RefreshCw size={14} className="animate-spin text-primary" />
          <span className="text-text-base">正在遍历 NAS 目录...</span>
          {progress && (
            <span className="text-xs text-text-muted tabular-nums">
              已扫描 {progress.files.toLocaleString()} 文件 · {progress.dirs.toLocaleString()} 目录
            </span>
          )}
          <button
            onClick={() => { void handleCancelScan(); }}
            disabled={cancelling}
            className="ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-surface-border text-xs text-text-muted hover:text-danger hover:border-danger/40 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            title="取消当前构成扫描"
          >
            <XCircle size={13} />
            {cancelling ? "取消中..." : "取消"}
          </button>
        </div>
      )}
      {scanError && (
        <div className="mb-4 px-4 py-3 rounded-lg border border-danger/40 bg-danger/10 text-danger text-sm flex items-center gap-2">
          <AlertTriangle size={14} /> 扫描失败：{scanError}
        </div>
      )}
      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg border border-danger/40 bg-danger/10 text-danger text-sm">
          {error}
        </div>
      )}

      {loading && (
        <div className="text-center py-16 text-text-muted text-sm">正在加载项目...</div>
      )}

      {/* 构成摘要 + 图表 */}
      {!loading && composition && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
            <SummaryCard icon={<HardDrive size={14} />} label="总占用" value={formatBytes(composition.total_bytes)} />
            <SummaryCard icon={<Files size={14} />} label="文件数" value={composition.file_count.toLocaleString()} />
            <SummaryCard icon={<FolderTree size={14} />} label="目录数" value={composition.dir_count.toLocaleString()} />
            <SummaryCard icon={<ScanSearch size={14} />} label="扫描于" value={formatRelative(composition.scanned_at)} />
          </div>

          {composition.partial && (
            <div className="mb-4 px-4 py-2 rounded-lg border border-warning/40 bg-warning-light text-warning text-xs flex items-center gap-2">
              <AlertTriangle size={12} /> 本次扫描提前中止（{composition.stop_reason}），数据可能不完整，建议重新扫描
            </div>
          )}

          <CompositionCharts composition={composition} />
        </>
      )}

      {/* 从未扫描的空态 */}
      {!loading && !composition && !error && (
        <div className="text-center py-16">
          <ScanSearch size={36} className="mx-auto text-text-muted mb-3" />
          <p className="text-text-base font-medium mb-1">尚未扫描该项目的构成</p>
          <p className="text-text-muted text-sm mb-4">
            点击「扫描构成」遍历 NAS，分析文件类型分布、子目录占比与目录树
          </p>
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="bg-surface-elevated rounded-lg border border-surface-border px-4 py-3">
      <div className="text-[10px] uppercase text-text-muted mb-1 flex items-center gap-1.5">
        {icon} {label}
      </div>
      <div className="text-lg font-bold text-text-base">{value}</div>
    </div>
  );
}
