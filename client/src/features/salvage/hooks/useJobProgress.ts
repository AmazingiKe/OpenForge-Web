/**
 * 职责: 统一任务进度拉取 hook（DB Pull 架构，四 lane 通用）
 * 场景: ProjectRadar(scan) / ProjectDetail(composition) / archive / scavenge 共用
 * 可替换性: lane 驱动取数；composition lane 需传 projectId 定位项目
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { jobsApi, type JobLane, type SalvageJob } from "@/shared/api/salvage";
import { JOB_ACTIVE_STATES } from "@/shared/constants/salvage";
import {
  POLL_JOB_RUNNING_MS,
  POLL_IDLE_MS,
} from "@/features/salvage/constants/polling";
import { useLivenessConfig } from "./useLivenessConfig";

export interface JobProgressView {
  job: SalvageJob | null;
  /** 进行中（含 paused）且 updated_at 距今超过 suspect 阈值 */
  isDead: boolean;
  /** 当前是否有进行中任务（queued/running/paused） */
  isRunning: boolean;
  /** "12 / 47 projects" 或 "12 projects · 总数未知"；无 job 时空串 */
  percentLabel: string;
  /** 强制立即拉一次（手动触发后调用） */
  refresh: () => Promise<void>;
}

export interface UseJobProgressOptions {
  /** composition lane 必传：定位到具体项目；其余 lane 忽略 */
  projectId?: string;
}

export function useJobProgress(
  lane: JobLane,
  options?: UseJobProgressOptions,
): JobProgressView {
  const projectId = options?.projectId;
  const liveness = useLivenessConfig();
  const [job, setJob] = useState<SalvageJob | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current === null) {
      return;
    }
    clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  // 拉 latest：空闲态展示"上次"信息 + 进行中轮询拿进度
  const tick = useCallback(async () => {
    try {
      const latest = await jobsApi.getLatestJob(lane, projectId);
      setJob(latest);
    } catch (err) {
      console.warn("[useJobProgress] fetch latest failed", err);
    }
  }, [lane, projectId]);

  const isRunning = job !== null && JOB_ACTIVE_STATES.has(job.state);

  // 启动 + 节奏切换：进行中 1s / 空闲 30s
  useEffect(() => {
    void tick();
    let interval = POLL_IDLE_MS;
    if (isRunning) {
      interval = POLL_JOB_RUNNING_MS;
    }
    timerRef.current = setInterval(() => {
      void tick();
    }, interval);
    return () => {
      clearTimer();
    };
  }, [isRunning, tick, clearTimer]);

  // 判活：仅进行中阶段才有"挂起"概念；终态不判
  let isDead = false;
  if (isRunning && job) {
    const lag = Date.now() - new Date(job.updated_at).getTime();
    isDead = lag > liveness.suspectThresholdSec * 1000;
  }

  const percentLabel = buildPercentLabel(job);

  return { job, isDead, isRunning, percentLabel, refresh: tick };
}

function buildPercentLabel(job: SalvageJob | null): string {
  if (!job) {
    return "";
  }
  if (job.units_total === undefined || job.units_total === null) {
    return `${job.units_done} ${job.unit_label} · 总数未知`;
  }
  return `${job.units_done} / ${job.units_total} ${job.unit_label}`;
}
