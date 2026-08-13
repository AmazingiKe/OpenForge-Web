/**
 * 职责: 统一任务表 salvage_jobs 的 REST API client（四 lane 共用）
 * 场景: useJobProgress 轮询 current/latest；任务列表/取消/删除
 * 可替换性: 后端 snake_case 直接对齐前端类型，无映射层（同 composition 策略）
 */

import type {
  CancelJobResponse,
  JobBaseState,
  JobLane,
  JobListResponse,
  ListJobsFilter,
  PauseJobResponse,
  ResumeJobResponse,
  SalvageJob,
} from "@/shared/types/salvage";
import { salvageHttp, SalvageApiError } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";

export const jobsApi = {
  /** 列表查询；过滤参数全部可选，undefined 自动跳过 */
  list(filter?: ListJobsFilter): Promise<JobListResponse> {
    return salvageHttp.get<JobListResponse>(SALVAGE_ENDPOINTS.jobs(), {
      query: {
        lane: filter?.lane,
        kind: filter?.kind,
        project_id: filter?.project_id,
        state: filter?.state,
        limit: filter?.limit,
        offset: filter?.offset,
        include_deleted: filter?.include_deleted,
      },
    });
  },

  /** 单任务详情 */
  getJob(id: string): Promise<SalvageJob> {
    return salvageHttp.get<SalvageJob>(SALVAGE_ENDPOINTS.job(id));
  },

  /**
   * 拉某 lane 最新一条任务（按 started_at DESC）；后端空集返回 204 → null
   * composition lane 需带 projectId 定位到具体项目
   */
  async getLatestJob(lane: JobLane, projectId?: string): Promise<SalvageJob | null> {
    const res = await salvageHttp.get<SalvageJob | undefined>(
      SALVAGE_ENDPOINTS.jobLatest(),
      { query: { lane, project_id: projectId } },
    );
    if (!res) {
      return null;
    }
    return res;
  },

  /**
   * 拉某 lane 当前进行中任务（queued/running/paused）；无则 204 → null
   * 用于：触发后确认 job_id、按钮置灰判断
   */
  async getCurrentJob(lane: JobLane, projectId?: string): Promise<SalvageJob | null> {
    const res = await salvageHttp.get<SalvageJob | undefined>(
      SALVAGE_ENDPOINTS.jobCurrent(),
      { query: { lane, project_id: projectId } },
    );
    if (!res) {
      return null;
    }
    return res;
  },

  /**
   * 取消任务（仅进行中可取消）
   * 终态时后端 409 {error:"job_already_terminal"}；调用方按需捕获
   */
  cancelJob(id: string): Promise<CancelJobResponse> {
    return salvageHttp.post<CancelJobResponse>(SALVAGE_ENDPOINTS.jobCancel(id));
  },

  /**
   * 暂停任务（queued/running → paused）；整任务作废、不保留断点。
   * actor 经 ?actor= 传后端写溯源；非可暂停态后端 409 {error:"job_not_pausable"}
   */
  pauseJob(id: string, actor?: string): Promise<PauseJobResponse> {
    return salvageHttp.post<PauseJobResponse>(SALVAGE_ENDPOINTS.jobPause(id), {
      query: { actor },
    });
  },

  /**
   * 恢复任务：终结旧行 + 返回重触发提示（lane/kind/project/payload）。
   * 执行不在此完成——前端据响应走原 lane 触发端点从头重跑（纯手动）。
   * 非 paused 态后端 409 {error:"job_not_paused"}
   */
  resumeJob(id: string, actor?: string): Promise<ResumeJobResponse> {
    return salvageHttp.post<ResumeJobResponse>(SALVAGE_ENDPOINTS.jobResume(id), {
      query: { actor },
    });
  },

  /**
   * 删除任务（仅终态可删）；成功 204
   * 非终态时后端 409 {error:"job_not_terminal", hint}；调用方需先取消
   */
  deleteJob(id: string): Promise<void> {
    return salvageHttp.delete<void>(SALVAGE_ENDPOINTS.job(id));
  },

  /**
   * 一键清空历史：批量软删全部终态任务（inflight 不受影响）；返回清掉的条数
   */
  clearHistory(): Promise<ClearHistoryResponse> {
    return salvageHttp.delete<ClearHistoryResponse>(SALVAGE_ENDPOINTS.jobsHistory());
  },
};

/** DELETE /jobs/history 响应 */
export interface ClearHistoryResponse {
  deleted: number;
}

// 后端 409 错误码常量（避免业务文件 hardcode 字符串匹配）
export const JOB_ERR_ALREADY_TERMINAL = "job_already_terminal";
export const JOB_ERR_NOT_TERMINAL = "job_not_terminal";

/** 判定 SalvageApiError 是否为"任务未终结，不可删除"（删除前需先取消） */
export function isJobNotTerminalError(err: unknown): boolean {
  if (!(err instanceof SalvageApiError)) {
    return false;
  }
  if (err.status !== 409) {
    return false;
  }
  return err.details?.error === JOB_ERR_NOT_TERMINAL;
}

// 透传类型别名，避免调用方再 import types（就近可用）
export type { SalvageJob, JobLane, JobBaseState, ListJobsFilter, JobListResponse };
