/**
 * 职责: SalvageJob → 视图字段解析（标题 / 项目反查 / 溯源最后操作人 / 详情路由）
 * 场景: 任务面板 RealTimeLanes / HistoryTimeline 共用，避免两处复制解析逻辑
 * 可替换性: 纯函数，无副作用；新增 lane 仅扩展本文件
 */
import type { JobLane, SalvageJob } from "@/shared/types/salvage";
import { JOB_LANE_LABELS } from "@/shared/constants/salvage";

/** 任务标题：绑定项目取项目名，全局任务（无项目）回退 lane 名 */
export function resolveJobTitle(job: SalvageJob): string {
  if (!job.salvage_project_id) {
    return JOB_LANE_LABELS[job.lane];
  }
  if (job.project_name) {
    return job.project_name;
  }
  if (job.project_code) {
    return job.project_code;
  }
  return job.salvage_project_id;
}

/** 任务对象路径：优先项目路径，回退进度当前对象，再回退空串 */
export function resolveJobPath(job: SalvageJob): string {
  if (job.project_path) {
    return job.project_path;
  }
  if (job.progress_current) {
    return job.progress_current;
  }
  return "";
}

/** 提交人（谁提交）：created_by 优先，回退触发用户 */
export function resolveCreatedBy(job: SalvageJob): string | null {
  if (job.created_by) {
    return job.created_by;
  }
  if (job.triggered_by_user) {
    return job.triggered_by_user;
  }
  return null;
}

/** 最后操作人 + 动作 + 时间：恢复 > 取消 > 暂停 优先级（终态/挂起态各取其一） */
export interface LastActor {
  actor: string;
  action: string;
  at: string | null;
}

export function resolveLastActor(job: SalvageJob): LastActor | null {
  if (job.resumed_by) {
    return { actor: job.resumed_by, action: "恢复", at: job.resumed_at ?? null };
  }
  if (job.cancelled_by) {
    return { actor: job.cancelled_by, action: "取消", at: job.cancelled_at ?? null };
  }
  if (job.paused_by) {
    return { actor: job.paused_by, action: "暂停", at: job.paused_at ?? null };
  }
  return null;
}

/** 最后操作人展示文案："张三 取消"；无操作返回 null */
export function resolveLastActorLabel(job: SalvageJob): string | null {
  const last = resolveLastActor(job);
  if (last === null) {
    return null;
  }
  return `${last.actor} ${last.action}`;
}

/** 详情路由：仅归档迁移行有独立详情页，其余 lane 暂无 → null */
export function resolveDetailRoute(job: SalvageJob): string | null {
  if (job.lane === "archive") {
    return `/salvage/archive/${job.id}`;
  }
  return null;
}

/** lane → 中文名（透出便于消费方就近引用，不再单独 import 常量） */
export function laneLabel(lane: JobLane): string {
  return JOB_LANE_LABELS[lane];
}
