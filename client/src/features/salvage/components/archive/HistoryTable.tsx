/**
 * 职责: 归档历史表 —— 按 created_at 倒序展示 ArchiveJob 列表
 * 场景: ArchiveDashboard Section C
 * 可替换性: 纯展示；数据由 props 注入；onOpen 让外层挂详情跳转
 */
import { ChevronRight } from "lucide-react";
import type { ArchiveJob, JobStatus } from "@/features/salvage/types/archive";
import { JobStatusBadge } from "@/features/salvage/components/common/StatusBadge";
import { formatRelative } from "@/features/salvage/utils/format";

// 进行中状态集合：用于决定是否显示进度
const ACTIVE_STATUSES: JobStatus[] = [
  "pending",
  "locked",
  "scanning",
  "migrating",
  "paused",
  "verifying",
  "source_deleting",
];

interface Props {
  jobs: ArchiveJob[];
  onOpen?: (job: ArchiveJob) => void;
}

export function HistoryTable({ jobs, onOpen }: Props) {
  // 倒序拷贝，避免变更 props
  const sorted = [...jobs].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  if (sorted.length === 0) {
    return (
      <div className="text-center py-10 text-text-muted text-sm">
        暂无归档历史
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase text-text-muted border-b border-surface-border">
            <th className="py-2 px-3 font-medium">时间</th>
            <th className="py-2 px-3 font-medium">项目</th>
            <th className="py-2 px-3 font-medium">源 → 目标</th>
            <th className="py-2 px-3 font-medium">状态</th>
            <th className="py-2 px-3 font-medium">操作人</th>
            <th className="py-2 px-3 font-medium w-8" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((job) => {
            const isActive = ACTIVE_STATUSES.includes(job.status);
            const pct = `${job.progress.progress_percent}%`;
            const operator = "—"; // 后端暂未提供 created_by 字段
            return (
              <tr
                key={job.id}
                className="border-b border-surface-border last:border-b-0 hover:bg-surface-elevated/60"
              >
                <td className="py-2 px-3 text-xs text-text-secondary whitespace-nowrap">
                  {formatRelative(job.created_at)}
                </td>
                <td className="py-2 px-3">
                  <div className="font-medium text-text-base">
                    {job.project_code}
                  </div>
                </td>
                <td className="py-2 px-3">
                  <div
                    className="text-[11px] font-mono text-text-muted truncate max-w-[360px]"
                    title={`${job.source_path} → ${job.target_path}`}
                  >
                    {job.source_path} → {job.target_path}
                  </div>
                </td>
                <td className="py-2 px-3">
                  <div className="flex items-center gap-2">
                    <JobStatusBadge status={job.status} />
                    {isActive && (
                      <span className="text-xs text-text-muted">{pct}</span>
                    )}
                  </div>
                </td>
                <td className="py-2 px-3 text-xs text-text-secondary">
                  {operator}
                </td>
                <td className="py-2 px-3 text-right">
                  {onOpen && (
                    <button
                      type="button"
                      onClick={() => onOpen(job)}
                      className="text-text-muted hover:text-primary"
                      aria-label="查看详情"
                    >
                      <ChevronRight size={16} />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
