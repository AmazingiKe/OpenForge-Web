/**
 * 职责: 实时进行中（四 lane 统一，按 lane 分组）—— 进度 + 暂停/恢复/取消
 * 场景: 任务页上半部分；单源 jobsApi.list 的进行中集合（queued/running/paused）
 * 可替换性: 数据通过 props 注入；操作回调由父级注入，本组件纯展示 + 事件上抛
 */
import { Activity, Ban, Pause, Play } from "lucide-react";
import type { JobLane, SalvageJob } from "@/shared/types/salvage";
import { Badge } from "@/features/salvage/components/common/StatusBadge";
import {
  JOB_KIND_LABELS,
  JOB_LANE_LABELS,
  JOB_STATE_LABELS,
} from "@/shared/constants/salvage";
import { resolveJobTitle } from "./jobView";

interface Props {
  // 进行中任务（含 paused）；按 started_at 倒序，已由父级过滤
  activeJobs: SalvageJob[];
  // 操作中的任务 id：按钮置灰防抖
  busyId: string | null;
  onPauseJob: (id: string) => void;
  onResumeJob: (id: string) => void;
  onCancelJob: (id: string) => void;
}

// 单 lane 分组结构
interface LaneGroup {
  lane: JobLane;
  jobs: SalvageJob[];
}

/** kind 中文名；后端可能返回字面量外 kind，回退原值容错 */
function resolveKindLabel(kind: string): string {
  const label = JOB_KIND_LABELS[kind as keyof typeof JOB_KIND_LABELS];
  if (label === undefined) {
    return kind;
  }
  return label;
}

/** 按 lane 分组（保持 JOB_LANE_LABELS 的固定顺序，空 lane 不渲染） */
function groupByLane(jobs: SalvageJob[]): LaneGroup[] {
  const order: JobLane[] = ["scan", "archive", "scavenge", "composition"];
  const groups: LaneGroup[] = [];
  for (const lane of order) {
    const laneJobs = jobs.filter((j) => j.lane === lane);
    if (laneJobs.length === 0) {
      continue;
    }
    groups.push({ lane, jobs: laneJobs });
  }
  return groups;
}

// 图标按钮：统一手感
function IconButton(props: {
  onClick: () => void;
  disabled: boolean;
  title: string;
  tone: "muted" | "danger";
  children: React.ReactNode;
}) {
  let toneClass = "text-text-muted hover:text-primary hover:bg-primary-pale";
  if (props.tone === "danger") {
    toneClass = "text-text-muted hover:text-danger hover:bg-danger-light";
  }
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
      className={`p-1 rounded-md transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${toneClass}`}
    >
      {props.children}
    </button>
  );
}

// 单任务卡片
function JobCard(props: {
  job: SalvageJob;
  busyId: string | null;
  onPauseJob: (id: string) => void;
  onResumeJob: (id: string) => void;
  onCancelJob: (id: string) => void;
}) {
  const { job, busyId } = props;
  const disabled = busyId === job.id;
  const isPaused = job.state === "paused";

  return (
    <div className="border border-surface-border rounded-lg p-3 hover:border-primary-light transition-all">
      <div className="flex items-center justify-between mb-1.5 gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-semibold text-sm truncate">
            {resolveJobTitle(job)}
          </span>
          <Badge variant="info">{resolveKindLabel(job.kind)}</Badge>
          <Badge variant="warning">{JOB_STATE_LABELS[job.state]}</Badge>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {/* paused → 恢复（从头重跑）；进行中 → 暂停 */}
          {isPaused ? (
            <IconButton
              onClick={() => props.onResumeJob(job.id)}
              disabled={disabled}
              title="恢复任务（从头重跑）"
              tone="muted"
            >
              <Play size={14} />
            </IconButton>
          ) : (
            <IconButton
              onClick={() => props.onPauseJob(job.id)}
              disabled={disabled}
              title="暂停任务"
              tone="muted"
            >
              <Pause size={14} />
            </IconButton>
          )}
          <IconButton
            onClick={() => props.onCancelJob(job.id)}
            disabled={disabled}
            title="取消任务"
            tone="danger"
          >
            <Ban size={14} />
          </IconButton>
        </div>
      </div>
      <div className="h-1 rounded-full bg-surface-base overflow-hidden mb-1">
        <div
          className="h-full bg-primary transition-all"
          style={{ width: `${job.progress_percent}%` }}
        />
      </div>
      <div className="text-[10px] text-text-muted font-mono flex justify-between gap-2">
        <span className="truncate">
          {job.progress_message ?? `${job.units_done} ${job.unit_label}`}
        </span>
        <span className="shrink-0">{job.progress_percent}%</span>
      </div>
    </div>
  );
}

export default function RealTimeLanes(props: Props) {
  const groups = groupByLane(props.activeJobs);

  return (
    <div className="bg-surface-elevated rounded-xl border border-surface-border overflow-hidden">
      <div className="px-4 py-3 border-b border-surface-border flex items-center gap-2">
        <Activity size={16} className="text-primary" />
        <span className="font-semibold text-sm text-text-base">实时进行中</span>
        <span className="ml-auto text-xs text-text-muted">
          {props.activeJobs.length} 项
        </span>
      </div>

      <div className="p-3 flex flex-col gap-4">
        {props.activeJobs.length === 0 && (
          <div className="text-center py-8 text-text-muted text-xs">
            暂无进行中的任务
          </div>
        )}
        {groups.map((group) => (
          <div key={group.lane} className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs text-text-muted">
              <span className="font-semibold">{JOB_LANE_LABELS[group.lane]}</span>
              <span>{group.jobs.length} 项</span>
            </div>
            {group.jobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                busyId={props.busyId}
                onPauseJob={props.onPauseJob}
                onResumeJob={props.onResumeJob}
                onCancelJob={props.onCancelJob}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
