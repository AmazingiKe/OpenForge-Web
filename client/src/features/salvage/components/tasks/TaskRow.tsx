/**
 * 职责: 任务历史流水单行（统一 SalvageJob：lane 徽章 + 对象 + 状态 + 溯源 + 详情）
 * 场景: HistoryTimeline 表格行；四 lane 共用，不再区分归档/清扫专属行
 * 可替换性: UnifiedTaskRow 与具体 lane 解耦；溯源/详情路由由父级注入
 */
import { Link } from "react-router-dom";
import { formatRelative } from "@/features/salvage/utils/format";
import { Badge } from "@/features/salvage/components/common/StatusBadge";
import type { JobBaseState, JobLane } from "@/shared/types/salvage";
import { JOB_LANE_LABELS, JOB_STATE_LABELS } from "@/shared/constants/salvage";

type Variant = "neutral" | "info" | "success" | "warning" | "danger";

// 终态 → 徽章配色：策略放数据，渲染读字典（与 CompositionJobsPanel 同源口径）
const STATE_VARIANT: Record<JobBaseState, Variant> = {
  queued: "neutral",
  running: "warning",
  paused: "neutral",
  done: "success",
  partial: "info",
  failed: "danger",
  dead: "danger",
  cancelled: "neutral",
};

// lane → 徽章配色：四泳道各一色，禁止硬编码
const LANE_VARIANT: Record<JobLane, Variant> = {
  scan: "info",
  archive: "success",
  scavenge: "warning",
  composition: "info",
};

export interface UnifiedTaskRow {
  // 全局唯一行 key（lane:id 复合，避免跨 lane id 撞车）
  rowKey: string;
  // 任务原始 id：用于操作回调定位
  jobId: string;
  lane: JobLane;
  created_at: string;
  state: JobBaseState;
  // 展示标题：项目名 / lane 名兜底
  object_title: string;
  object_path: string;
  // 所属项目 id：任务行反查回项目详情（无则不渲染跳转）
  project_id: string | null;
  // 创建人（谁提交）：created_by 优先，回退 triggered_by_user
  created_by: string | null;
  // 最后操作人 + 动作描述（谁取消/暂停/恢复）：无操作则为 null
  last_actor: string | null;
  last_action_at: string | null;
  // 详情路由：归档行可跳详情，其余 lane 无则为 null
  detail_route: string | null;
}

interface Props {
  row: UnifiedTaskRow;
}

function resolveStateVariant(state: JobBaseState): Variant {
  const variant = STATE_VARIANT[state];
  if (variant === undefined) {
    return "neutral";
  }
  return variant;
}

// 标题块：有项目 id 则可点回项目详情，否则纯文本（全局任务无绑定项目）
function ObjectCell({ row }: { row: UnifiedTaskRow }) {
  if (row.project_id !== null) {
    return (
      <Link
        to={`/salvage/projects/${row.project_id}`}
        className="block font-semibold text-text-base truncate hover:text-primary hover:underline"
      >
        {row.object_title}
      </Link>
    );
  }
  return (
    <span className="block font-semibold text-text-base truncate">
      {row.object_title}
    </span>
  );
}

// 操作人列：区分「创建人 vs 最后操作人」——创建人常驻，有后续操作则补一行
function ActorCell({ row }: { row: UnifiedTaskRow }) {
  return (
    <div className="flex flex-col gap-0.5 text-xs leading-tight">
      <span className="text-text-muted truncate" title="提交人">
        {row.created_by ?? "—"}
      </span>
      {row.last_actor !== null && (
        <span className="text-[10px] text-text-secondary truncate" title="最后操作">
          {row.last_actor}
          {row.last_action_at !== null && ` · ${formatRelative(row.last_action_at)}`}
        </span>
      )}
    </div>
  );
}

export default function TaskRow({ row }: Props) {
  return (
    <div className="grid grid-cols-12 items-center gap-3 px-4 py-2.5 border-b border-surface-border hover:bg-surface-base transition-colors text-sm">
      <div className="col-span-2 text-xs text-text-muted font-mono">
        {formatRelative(row.created_at)}
      </div>
      <div className="col-span-1">
        <Badge variant={LANE_VARIANT[row.lane]}>{JOB_LANE_LABELS[row.lane]}</Badge>
      </div>
      <div className="col-span-3 min-w-0">
        <ObjectCell row={row} />
        <div className="text-[11px] text-text-muted font-mono truncate">
          {row.object_path}
        </div>
      </div>
      <div className="col-span-2">
        <Badge variant={resolveStateVariant(row.state)}>
          {JOB_STATE_LABELS[row.state]}
        </Badge>
      </div>
      <div className="col-span-3">
        <ActorCell row={row} />
      </div>
      <div className="col-span-1 text-right">
        {row.detail_route !== null && (
          <Link to={row.detail_route} className="text-xs text-primary hover:underline">
            详情
          </Link>
        )}
      </div>
    </div>
  );
}
