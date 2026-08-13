/**
 * 职责: Salvage 任务面板 —— 单源 jobsApi.list（四 lane）：实时进行中 + 历史流水 + 暂停/恢复/取消/删除/溯源
 * 场景: /salvage/activity（导航 label 为「任务」）
 * 可替换性: 归档已并入 salvage_jobs，四 lane 全走 /jobs，不再单独拉 archiveApi（单一数据源）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListChecks } from "lucide-react";
import {
  jobsApi,
  isJobNotTerminalError,
  type SalvageJob,
} from "@/shared/api/salvage";
import type { JobLane } from "@/shared/types/salvage";
import {
  JOB_ACTIVE_STATES,
  JOB_TERMINAL_STATES,
} from "@/shared/constants/salvage";
import {
  POLL_LIST_ACTIVE_MS,
  POLL_IDLE_MS,
} from "@/features/salvage/constants/polling";
import { useAuth } from "@/shared/context/AuthContext";
import RealTimeLanes from "@/features/salvage/components/tasks/RealTimeLanes";
import HistoryTimeline from "@/features/salvage/components/tasks/HistoryTimeline";
import ConfirmDialog from "@/features/salvage/components/common/ConfirmDialog";
import { Badge } from "@/features/salvage/components/common/StatusBadge";
import {
  reTriggerFromResume,
  type ReTriggerResult,
} from "@/features/salvage/components/tasks/resumeDispatch";
import { resolveJobTitle } from "@/features/salvage/components/tasks/jobView";

// 单源拉取：四 lane 各拉一批，合并后按 state 分流
const LANES: JobLane[] = ["scan", "archive", "scavenge", "composition"];
// 单 lane 列表规模（一次足量，避免分页复杂度）
const TASK_LIST_LIMIT = 50;
// 内联提示自动消失时长
const NOTICE_AUTO_DISMISS_MS = 6_000;

type Variant = "neutral" | "info" | "success" | "warning" | "danger";

interface Notice {
  text: string;
  variant: Variant;
}

// 待确认取消的目标：label 给确认文案展示
interface PendingCancel {
  id: string;
  label: string;
}

function isToday(iso: string): boolean {
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export default function TasksDashboard() {
  const { currentUser } = useAuth();
  // 操作溯源 actor：取当前登录用户名；无 auth 时 undefined（后端按匿名处理）
  const actor = currentUser?.name;

  const [jobs, setJobs] = useState<SalvageJob[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  // 操作中的任务 id：按钮置灰防抖
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingCancel, setPendingCancel] = useState<PendingCancel | null>(null);
  // 一键清空历史：确认框开关 + 请求中置灰
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current === null) {
      return;
    }
    clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  // 单源拉取：四 lane 并发，合并后按 started_at 倒序
  const tick = useCallback(async () => {
    try {
      const results = await Promise.all(
        LANES.map((lane) => jobsApi.list({ lane, limit: TASK_LIST_LIMIT })),
      );
      const merged: SalvageJob[] = [];
      for (const res of results) {
        merged.push(...res.items);
      }
      merged.sort((a, b) => b.started_at.localeCompare(a.started_at));
      setJobs(merged);
    } catch (err) {
      console.warn("[TasksDashboard] fetch jobs failed", err);
    }
  }, []);

  // 分流：进行中（含 paused） / 历史终态
  const activeJobs = useMemo(
    () => jobs.filter((j) => JOB_ACTIVE_STATES.has(j.state)),
    [jobs],
  );
  const historyJobs = useMemo(
    () => jobs.filter((j) => JOB_TERMINAL_STATES.has(j.state)),
    [jobs],
  );

  const hasActive = activeJobs.length > 0;

  // 顶部统计：进行中 / 今日完成 / 失败
  const stats = useMemo(() => {
    let completedToday = 0;
    let failedCount = 0;
    for (const j of jobs) {
      if (j.state === "done" && isToday(j.finished_at ?? j.updated_at)) {
        completedToday += 1;
      }
      if (j.state === "failed" || j.state === "dead") {
        failedCount += 1;
      }
    }
    return { activeCount: activeJobs.length, completedToday, failedCount };
  }, [jobs, activeJobs]);

  // 启动 + 节奏切换：有进行中 2s / 全终态降到 30s；卸载清理
  useEffect(() => {
    void tick();
    let interval = POLL_IDLE_MS;
    if (hasActive) {
      interval = POLL_LIST_ACTIVE_MS;
    }
    timerRef.current = setInterval(() => {
      void tick();
    }, interval);
    return () => {
      clearTimer();
    };
  }, [hasActive, tick, clearTimer]);

  // 内联提示自动消失
  useEffect(() => {
    if (!notice) {
      return;
    }
    const id = window.setTimeout(() => setNotice(null), NOTICE_AUTO_DISMISS_MS);
    return () => window.clearTimeout(id);
  }, [notice]);

  // 暂停：queued/running → paused，写 paused_by；成功后刷新
  const handlePause = useCallback(
    async (id: string) => {
      setBusyId(id);
      try {
        await jobsApi.pauseJob(id, actor);
        await tick();
        setNotice({ text: "已暂停任务", variant: "info" });
      } catch (err) {
        console.warn("[TasksDashboard] pause failed", err);
        setNotice({ text: "暂停失败，请稍后重试", variant: "danger" });
      } finally {
        setBusyId(null);
      }
    },
    [actor, tick],
  );

  // 恢复：终结旧行 + 按 lane 从头重跑（resume 语义=不续断点）
  const handleResume = useCallback(
    async (id: string) => {
      setBusyId(id);
      try {
        const resp = await jobsApi.resumeJob(id, actor);
        const result: ReTriggerResult = await reTriggerFromResume(resp, actor);
        await tick();
        let variant: Variant = "danger";
        if (result.triggered) {
          variant = "success";
        }
        setNotice({ text: result.message, variant });
      } catch (err) {
        console.warn("[TasksDashboard] resume failed", err);
        setNotice({ text: "恢复失败，请稍后重试", variant: "danger" });
      } finally {
        setBusyId(null);
      }
    },
    [actor, tick],
  );

  // 点击取消：定位任务取 label，打开确认框（不立即执行）
  const requestCancel = useCallback(
    (id: string) => {
      const job = jobs.find((j) => j.id === id);
      let label = id;
      if (job !== undefined) {
        label = resolveJobTitle(job);
      }
      setPendingCancel({ id, label });
    },
    [jobs],
  );

  // 确认取消：写 cancelled_by；成功后刷新
  const confirmCancel = useCallback(async () => {
    if (!pendingCancel) {
      return;
    }
    const target = pendingCancel;
    setPendingCancel(null);
    setBusyId(target.id);
    try {
      await jobsApi.cancelJob(target.id);
      await tick();
      setNotice({ text: "已发起取消，任务即将终止", variant: "info" });
    } catch (err) {
      console.warn("[TasksDashboard] cancel failed", err);
      setNotice({ text: "取消失败，请稍后重试", variant: "danger" });
    } finally {
      setBusyId(null);
    }
  }, [pendingCancel, tick]);

  // 删除：仅终态可删；非终态 409 → 提示先取消
  const handleDelete = useCallback(
    async (id: string) => {
      setBusyId(id);
      try {
        await jobsApi.deleteJob(id);
        await tick();
        setNotice({ text: "已删除任务记录", variant: "success" });
      } catch (err) {
        if (isJobNotTerminalError(err)) {
          setNotice({ text: "请先取消任务", variant: "warning" });
        } else {
          console.warn("[TasksDashboard] delete failed", err);
          setNotice({ text: "删除失败，请稍后重试", variant: "danger" });
        }
      } finally {
        setBusyId(null);
      }
    },
    [tick],
  );

  // 一键清空历史：后端批量软删全部终态任务（inflight 不受影响）
  const confirmClearHistory = useCallback(async () => {
    setClearConfirmOpen(false);
    setClearing(true);
    try {
      const res = await jobsApi.clearHistory();
      await tick();
      setNotice({ text: `已清空 ${res.deleted} 条历史记录`, variant: "success" });
    } catch (err) {
      console.warn("[TasksDashboard] clear history failed", err);
      setNotice({ text: "清空历史失败，请稍后重试", variant: "danger" });
    } finally {
      setClearing(false);
    }
  }, [tick]);

  return (
    <div className="p-6 max-w-[1400px] mx-auto flex flex-col gap-5">
      {/* 标题 */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-base mb-1 flex items-center gap-2">
            <ListChecks size={22} className="text-primary" /> 任务
          </h1>
          <p className="text-sm text-text-muted">
            归档 / 清扫 / 扫描 / 构成任务的实时进度 + 历史流水（单源 /jobs）
          </p>
        </div>
        {notice && <Badge variant={notice.variant}>{notice.text}</Badge>}
      </div>

      {/* 顶部统计 */}
      <div className="flex items-center gap-6 px-4 py-3 bg-surface-elevated rounded-xl border border-surface-border text-sm">
        <div className="flex items-center gap-2">
          <span className="text-text-muted">进行中</span>
          <span className="font-semibold text-primary">{stats.activeCount}</span>
        </div>
        <div className="w-px h-4 bg-surface-border" />
        <div className="flex items-center gap-2">
          <span className="text-text-muted">今日完成</span>
          <span className="font-semibold text-success">{stats.completedToday}</span>
        </div>
        <div className="w-px h-4 bg-surface-border" />
        <div className="flex items-center gap-2">
          <span className="text-text-muted">失败</span>
          <span className="font-semibold text-danger">{stats.failedCount}</span>
        </div>
      </div>

      {/* 实时进行中（四 lane 分组） */}
      <RealTimeLanes
        activeJobs={activeJobs}
        busyId={busyId}
        onPauseJob={handlePause}
        onResumeJob={handleResume}
        onCancelJob={requestCancel}
      />

      {/* 历史流水（四 lane 统一） */}
      <HistoryTimeline
        jobs={historyJobs}
        busyId={busyId}
        onDeleteJob={handleDelete}
        onClearHistory={() => setClearConfirmOpen(true)}
        clearing={clearing}
      />

      <ConfirmDialog
        open={pendingCancel !== null}
        tone="danger"
        title="取消任务?"
        description={
          pendingCancel
            ? `将取消「${pendingCancel.label}」，已处理的进度不会回滚。`
            : undefined
        }
        confirmLabel="取消任务"
        cancelLabel="返回"
        onConfirm={() => void confirmCancel()}
        onClose={() => setPendingCancel(null)}
      />

      {/* 一键清空历史确认 */}
      <ConfirmDialog
        open={clearConfirmOpen}
        tone="danger"
        title="清空历史流水?"
        description={`将删除全部 ${historyJobs.length} 条历史记录（进行中的任务不受影响），审计日志仍保留可追溯。`}
        confirmLabel="清空历史"
        cancelLabel="返回"
        onConfirm={() => void confirmClearHistory()}
        onClose={() => setClearConfirmOpen(false)}
      />
    </div>
  );
}
