/**
 * 职责: 任务历史流水（四 lane 统一，按创建时间倒序）+ 删除
 * 场景: 任务页下半部分；单源 jobsApi.list 的终态集合
 * 可替换性: 行构造封闭在内部，数据/删除回调通过 props 注入
 */
import { useMemo } from "react";
import { Trash2 } from "lucide-react";
import type { SalvageJob } from "@/shared/types/salvage";
import TaskRow, { type UnifiedTaskRow } from "./TaskRow";
import {
  resolveCreatedBy,
  resolveDetailRoute,
  resolveJobPath,
  resolveJobTitle,
  resolveLastActor,
} from "./jobView";

interface Props {
  // 终态任务集合（done/partial/failed/dead/cancelled）
  jobs: SalvageJob[];
  // 删除中的任务 id：按钮置灰
  busyId: string | null;
  onDeleteJob: (id: string) => void;
  // 一键清空全部历史（页面侧弹确认框后调后端批量软删）
  onClearHistory: () => void;
  // 清空进行中：按钮置灰
  clearing: boolean;
}

function buildRow(job: SalvageJob): UnifiedTaskRow {
  const last = resolveLastActor(job);
  let lastActor: string | null = null;
  let lastActionAt: string | null = null;
  if (last !== null) {
    lastActor = `${last.actor} ${last.action}`;
    lastActionAt = last.at;
  }
  return {
    rowKey: `${job.lane}:${job.id}`,
    jobId: job.id,
    lane: job.lane,
    created_at: job.created_at,
    state: job.state,
    object_title: resolveJobTitle(job),
    object_path: resolveJobPath(job),
    project_id: job.salvage_project_id ?? null,
    created_by: resolveCreatedBy(job),
    last_actor: lastActor,
    last_action_at: lastActionAt,
    detail_route: resolveDetailRoute(job),
  };
}

export default function HistoryTimeline({ jobs, busyId, onDeleteJob, onClearHistory, clearing }: Props) {
  const rows = useMemo<UnifiedTaskRow[]>(() => {
    const built = jobs.map(buildRow);
    built.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
    return built;
  }, [jobs]);

  return (
    <div className="bg-surface-elevated rounded-xl border border-surface-border overflow-hidden">
      {/* 头部 */}
      <div className="px-4 py-3 border-b border-surface-border flex items-center gap-2">
        <span className="text-sm font-semibold text-text-base">历史流水</span>
        <span className="text-xs text-text-muted">{rows.length} 条</span>
        {rows.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            disabled={clearing}
            className="ml-auto flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-surface-border text-text-secondary hover:text-danger hover:border-danger/40 hover:bg-danger-light transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 size={12} /> 清空历史
          </button>
        )}
      </div>

      {/* 表头 */}
      <div className="grid grid-cols-12 gap-3 px-4 py-2 bg-surface-base text-[11px] uppercase tracking-wider text-text-muted">
        <div className="col-span-2">时间</div>
        <div className="col-span-1">类型</div>
        <div className="col-span-3">对象</div>
        <div className="col-span-2">状态</div>
        <div className="col-span-3">操作人</div>
        <div className="col-span-1 text-right">详情</div>
      </div>

      {/* 表体：TaskRow 渲染前 6 列，删除按钮叠加在末列右侧（与详情共格） */}
      <div className="flex flex-col">
        {rows.length === 0 && (
          <div className="text-center py-10 text-text-muted text-xs">
            暂无历史记录
          </div>
        )}
        {rows.map((row) => (
          <div key={row.rowKey} className="relative">
            <TaskRow row={row} />
            <button
              type="button"
              disabled={busyId === row.jobId}
              onClick={() => onDeleteJob(row.jobId)}
              title="删除记录"
              className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-7 h-7 rounded-md text-text-muted hover:text-danger hover:bg-danger-light disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
