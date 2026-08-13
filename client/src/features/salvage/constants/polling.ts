/**
 * 职责: Salvage 任务轮询节奏常量（DB Pull 架构，ADR-0005）
 * 场景: ArchiveProvider / CompositionJobsPanel / useJobProgress 共用，禁止散落字面量
 * 可替换性: 调整轮询策略只改这里
 */

/** 详情页单任务轮询：进行中 */
export const POLL_JOB_RUNNING_MS = 1_000;
/** 列表级轮询：存在进行中任务时 */
export const POLL_LIST_ACTIVE_MS = 2_000;
/** 空闲轮询（无进行中任务） */
export const POLL_IDLE_MS = 30_000;
