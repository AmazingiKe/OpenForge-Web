/**
 * 职责: 归档任务卡片
 * 场景: Dashboard 列表项
 * 可替换性: 操作通过 onAction 注入
 */
import { ChevronRight, X, Trash2 } from "lucide-react";
import type { ArchiveJob } from "@/features/salvage/types/archive";
import { JobStatusBadge } from "@/features/salvage/components/common/StatusBadge";
import { formatBytes, formatRelative } from "@/features/salvage/utils/format";

/** 卡片可触发的操作：cancel = 中止任务；cleanup = 清源（需详情页二次确认） */
export type JobCardAction = "cancel" | "cleanup";

/** 进行中状态集合（与后端 inflight 五态 + pending 对齐）：决定是否显示进度条 */
const PROGRESS_VISIBLE_STATUSES: ArchiveJob["status"][] = [
  "locked",
  "scanning",
  "migrating",
  "verifying",
  "source_deleting",
  "paused",
];

interface Props {
  job: ArchiveJob;
  onOpen: (j: ArchiveJob) => void;
  onAction: (j: ArchiveJob, action: JobCardAction) => void;
}

export function JobCard({ job, onOpen, onAction }: Props) {
  const { progress } = job;
  const pct = progress.progress_percent;

  return (
    <div className="bg-surface-elevated rounded-xl border border-surface-border hover:border-primary-light transition-all p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onOpen(job)}>
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-bold text-text-base text-base hover:text-primary truncate">
              {job.project_code}
            </h3>
            <span className="text-[10px] font-mono text-text-secondary bg-surface-base px-1.5 py-0.5 rounded">
              {job.id}
            </span>
          </div>
          <div className="text-[10px] font-mono text-text-muted truncate" title={job.source_path}>
            {job.source_path} → {job.target_path}
          </div>
        </div>
        <JobStatusBadge status={job.status} />
      </div>

      {/* 进度条（多态进度契约：percent + units + message） */}
      {PROGRESS_VISIBLE_STATUSES.includes(job.status) && (
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-text-secondary font-medium">
              {pct}%
              {progress.progress_message ? ` · ${progress.progress_message}` : ""}
            </span>
            <span className="text-text-muted font-mono">
              {formatBytes(progress.units_done)}
              {progress.units_total !== null ? ` / ${formatBytes(progress.units_total)}` : " · 总量未知"}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-base overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
          {progress.progress_current && (
            <div className="mt-1 text-[10px] text-text-muted font-mono truncate" title={progress.progress_current}>
              ▸ {progress.progress_current}
            </div>
          )}
        </div>
      )}

      {/* 元数据 */}
      <div className="grid grid-cols-3 gap-3 text-xs">
        <div>
          <div className="text-[10px] text-text-muted uppercase mb-0.5">总大小</div>
          <div className="font-medium text-text-secondary">
            {progress.units_total !== null ? formatBytes(progress.units_total) : "—"}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-text-muted uppercase mb-0.5">创建</div>
          <div className="font-medium text-text-secondary">{formatRelative(job.created_at)}</div>
        </div>
        <div>
          <div className="text-[10px] text-text-muted uppercase mb-0.5">更新</div>
          <div className="font-medium text-text-secondary">{formatRelative(job.updated_at)}</div>
        </div>
      </div>

      {job.error && (
        <div className="text-[11px] text-danger bg-danger-light border border-danger/30 rounded px-2 py-1.5">
          ⚠ {job.error}
        </div>
      )}

      {/* 操作区（启动/暂停后端无入口，一期不提供；恢复 paused 任务在二期） */}
      <div className="flex items-center gap-2 pt-2 border-t border-surface-border">
        {["pending", "locked", "scanning", "migrating", "verifying", "paused"].includes(job.status) && (
          <button
            onClick={() => onAction(job, "cancel")}
            className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-surface-base text-danger hover:bg-danger-light transition-colors"
          >
            <X size={11} /> 中止
          </button>
        )}
        {job.status === "archived" && job.scan_passed && (
          <button
            onClick={() => onAction(job, "cleanup")}
            className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-danger text-text-inverse hover:opacity-90 transition-colors"
          >
            <Trash2 size={11} /> 清源
          </button>
        )}
        <button
          onClick={() => onOpen(job)}
          className="ml-auto p-1 rounded text-text-muted hover:text-primary transition-colors"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
