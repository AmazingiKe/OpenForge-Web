/**
 * 职责: 归档任务详情 —— 进度 / 元数据 / 操作（中止 / 清源二次确认）/ 错误
 * 场景: /archive/:jobId
 * 可替换性: 数据走 ArchiveProvider（进行中 2s 轮询）；清源直调 archiveApi.deleteSource
 */
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, FileCheck, HardDrive, ShieldCheck, X, Trash2, Loader2 } from "lucide-react";
import { JobStatusBadge } from "@/features/salvage/components/common/StatusBadge";
import { formatBytes, formatRelative } from "@/features/salvage/utils/format";
import { useArchive } from "@/features/salvage/providers/ArchiveProvider";
import { archiveApi } from "@/shared/api/salvage";
import type { JobStatus } from "@/features/salvage/types/archive";
import { ROUTES } from "@/routes/constants";

// 可中止状态集合（pending + inflight；与后端 Cancel 判定对齐）
const CANCELLABLE_STATUSES: JobStatus[] = [
  "pending",
  "locked",
  "scanning",
  "migrating",
  "verifying",
  "paused",
];

export default function ArchiveJobDetail() {
  const { jobId } = useParams();
  const navigate = useNavigate();
  const { jobs, cancelJob, refreshJobs } = useArchive();
  const job = jobs.find((j) => j.id === jobId);

  // 清源二次确认：输入项目名后才允许提交
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [confirmName, setConfirmName] = useState<string>("");
  const [deleting, setDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (!job) {
    return (
      <div className="p-6">
        <button
          onClick={() => navigate(ROUTES.SALVAGE_ACTIVITY)}
          className="text-sm text-primary hover:underline mb-4 flex items-center gap-1"
        >
          <ArrowLeft size={14} /> 返回任务列表
        </button>
        <div className="text-text-muted">任务不存在: {jobId}</div>
      </div>
    );
  }

  const { progress } = job;
  const pct = progress.progress_percent;
  const cancellable = CANCELLABLE_STATUSES.includes(job.status);
  const cleanupReady = job.status === "archived" && job.scan_passed;

  async function handleDeleteSource() {
    if (!job) {
      return;
    }
    setDeleteError(null);
    setDeleting(true);
    try {
      await archiveApi.deleteSource(job.id, { confirm_name: confirmName });
      setConfirmOpen(false);
      setConfirmName("");
      await refreshJobs();
    } catch (err: unknown) {
      let msg = String(err);
      if (err instanceof Error) {
        msg = err.message;
      }
      setDeleteError(msg);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="p-6 max-w-[1200px] mx-auto">
      <button
        onClick={() => navigate(ROUTES.SALVAGE_ACTIVITY)}
        className="text-sm text-text-muted hover:text-primary mb-4 flex items-center gap-1"
      >
        <ArrowLeft size={14} /> 返回任务列表
      </button>

      <div className="bg-surface-elevated rounded-xl border border-surface-border overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-surface-border flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h1 className="text-xl font-bold">{job.project_name}</h1>
              <span className="text-[11px] font-mono bg-surface-base px-2 py-0.5 rounded">
                {job.id}
              </span>
            </div>
            <div className="text-xs font-mono text-text-muted">
              {job.source_path} → {job.target_path}
            </div>
          </div>
          <JobStatusBadge status={job.status} />
        </div>

        {/* 进度（多态进度契约） */}
        <div className="px-6 py-5 border-b border-surface-border">
          <div className="flex items-center justify-between text-sm mb-2">
            <span className="font-semibold text-text-base">
              {progress.progress_message ?? "任务进度"}
            </span>
            <span className="text-text-muted font-mono">{pct}%</span>
          </div>
          <div className="h-2 rounded-full bg-surface-base overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-4 text-xs">
            <KV icon={<HardDrive size={12} />} label="已处理">
              {formatBytes(progress.units_done)}
              {progress.units_total !== null
                ? ` / ${formatBytes(progress.units_total)}`
                : " · 总量未知"}
            </KV>
            <KV icon={<FileCheck size={12} />} label="开始时间">
              {job.started_at ? formatRelative(job.started_at) : "—"}
            </KV>
            <KV icon={<FileCheck size={12} />} label="完成时间">
              {job.finished_at ? formatRelative(job.finished_at) : "—"}
            </KV>
          </div>
          {progress.progress_current && (
            <div className="mt-3 text-[11px] text-text-muted font-mono bg-surface-base rounded px-2 py-1.5 truncate">
              ▸ {progress.progress_current}
            </div>
          )}
        </div>

        {/* 元数据 */}
        <div className="px-6 py-5 grid grid-cols-2 md:grid-cols-3 gap-4 border-b border-surface-border">
          <KV icon={<ShieldCheck size={12} />} label="校验通过">
            {job.scan_passed ? "✅ 是" : "❌ 否"}
          </KV>
          <KV label="Manifest">
            {job.manifest_path ? "已生成" : "未生成"}
          </KV>
          <KV label="创建时间">{formatRelative(job.created_at)}</KV>
          <KV label="更新时间">{formatRelative(job.updated_at)}</KV>
        </div>

        {/* 错误 */}
        {job.error && (
          <div className="px-6 py-4 bg-danger-light border-b border-danger/30">
            <div className="text-sm font-semibold text-danger mb-1">⚠ 错误信息</div>
            <div className="text-sm text-danger font-mono">{job.error}</div>
          </div>
        )}

        {/* 操作区 */}
        <div className="px-6 py-4 flex items-center gap-2 bg-surface-base">
          <span className="text-xs text-text-muted mr-2">操作：</span>
          {cancellable && (
            <button
              onClick={() => void cancelJob(job.id)}
              className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-md bg-surface-elevated border border-danger/30 text-danger hover:bg-danger-light transition-colors"
            >
              <X size={12} /> 中止
            </button>
          )}
          {cleanupReady && (
            <button
              onClick={() => setConfirmOpen(true)}
              className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-md bg-danger text-text-inverse hover:opacity-90 transition-colors ml-auto"
            >
              <Trash2 size={12} /> 清源（需二次确认）
            </button>
          )}
          {job.status === "source_deleting" && (
            <span className="flex items-center gap-1 text-xs text-warning ml-auto">
              <Loader2 size={12} className="animate-spin" /> 正在删除源目录…
            </span>
          )}
          {!cancellable && !cleanupReady && job.status !== "source_deleting" && (
            <span className="text-xs text-text-muted">当前状态无可用操作</span>
          )}
        </div>
      </div>

      {/* 清源二次确认弹窗 */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-base rounded-xl border border-surface-border w-[min(480px,92vw)] shadow-xl">
            <div className="px-5 py-3 border-b border-surface-border">
              <h2 className="text-base font-semibold text-danger">清源确认 —— 不可逆操作</h2>
            </div>
            <div className="px-5 py-4 space-y-3 text-sm">
              <p className="text-text-secondary">
                将永久删除源目录：
                <span className="font-mono text-text-base block mt-1">{job.source_path}</span>
              </p>
              <p className="text-text-secondary">
                请输入项目名 <span className="font-semibold text-text-base">{job.project_name}</span> 以确认：
              </p>
              <input
                type="text"
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                placeholder="输入项目名确认"
                className="w-full px-3 py-2 rounded-lg border border-surface-border bg-surface-elevated text-sm font-mono"
              />
              {deleteError && (
                <div className="px-3 py-2 rounded-lg border border-danger/40 bg-danger/10 text-danger text-xs">
                  清源失败：{deleteError}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-surface-border">
              <button
                onClick={() => {
                  setConfirmOpen(false);
                  setConfirmName("");
                  setDeleteError(null);
                }}
                disabled={deleting}
                className="px-3 py-1.5 rounded-lg text-sm text-text-muted hover:text-text-base disabled:opacity-50"
              >
                取消
              </button>
              <button
                onClick={() => void handleDeleteSource()}
                disabled={confirmName !== job.project_name || deleting}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-danger text-text-inverse text-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deleting && <Loader2 size={14} className="animate-spin" />}
                确认删除源目录
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KV({ icon, label, children }: { icon?: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[10px] uppercase text-text-muted mb-0.5 flex items-center gap-1">
        {icon}
        {label}
      </div>
      <div className="text-sm font-medium text-text-secondary">{children}</div>
    </div>
  );
}
