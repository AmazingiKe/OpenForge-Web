/**
 * 职责: Salvage 统一任务（salvage_jobs）的泳道 / 种类常量与中文展示名
 * 场景: 任务筛选下拉、扫描按钮、任务行徽章共用；禁止业务文件散落字面量
 * 可替换性: 新增 lane / kind 只改本文件；展示名调整不动业务代码
 */

import type { JobBaseState, JobKind, JobLane } from "@/shared/types/salvage";

// ==================== 泳道 ====================

/** 四类业务泳道（顺序即 UI 展示顺序） */
export const JOB_LANES: JobLane[] = ["scan", "archive", "scavenge", "composition"];

/** 泳道中文展示名 */
export const JOB_LANE_LABELS: Record<JobLane, string> = {
  scan: "雷达扫描",
  archive: "归档",
  scavenge: "清扫",
  composition: "构成扫描",
};

// ==================== 种类 ====================

/** 任务种类全集（按 lane 归组，便于按 lane 取子集） */
export const JOB_KINDS: Record<JobLane, JobKind[]> = {
  scan: ["radar_index", "scan"],
  archive: ["migrate", "source_delete"],
  scavenge: ["shallow", "deep", "delete", "dir_migrate", "align", "project_delete"],
  composition: ["shallow", "deep"],
};

/** 种类中文展示名 */
export const JOB_KIND_LABELS: Record<JobKind, string> = {
  radar_index: "雷达索引",
  migrate: "迁移归档",
  source_delete: "源删除",
  scan: "扫描",
  shallow: "快速扫描",
  deep: "深度组成扫描",
  delete: "目录清理",
  dir_migrate: "目录迁移",
  align: "扫描对齐",
  project_delete: "项目删除",
};

// ==================== 构成扫描深度 ====================

/** 构成扫描深度种类（与 JobKind 的 shallow/deep 同源，单列便于按钮直接引用） */
export const COMPOSITION_SCAN_SHALLOW: Extract<JobKind, "shallow"> = "shallow";
export const COMPOSITION_SCAN_DEEP: Extract<JobKind, "deep"> = "deep";

// ==================== 体积截断原因 ====================

/**
 * size_stop_reason → 中文说明（与后端截断原因字符串对齐）
 * 提示里点明该调大哪个预算（系统全局设置 · 扫描预算）
 */
export const SIZE_STOP_REASON_LABELS: Record<string, string> = {
  budget_exceeded: "构成扫描超单项目预算，可在系统设置调大「构成扫描单项目预算」",
  max_rpc: "构成扫描超 listdir 调用上限，可在系统设置调大「listdir 调用上限」",
  depth_truncated: "目录层级超过扫描深度，建议执行深度扫描获取精确大小",
  ctx_cancel: "扫描被取消或暂停打断，重新扫描即可",
  per_project_budget: "快速扫描超单项目预算，可在系统设置调大「快速扫描单项目预算」",
};

// ==================== 状态判活 ====================

/**
 * "进行中"状态集合：判活 / 按钮置灰 / 列表分流统一引用
 * 注意：paused 也算进行中（任务挂起但未终结，可被取消）
 */
export const JOB_ACTIVE_STATES: ReadonlySet<JobBaseState> = new Set<JobBaseState>([
  "queued",
  "running",
  "paused",
]);

/** 终态集合：仅终态行才允许删除 */
export const JOB_TERMINAL_STATES: ReadonlySet<JobBaseState> = new Set<JobBaseState>([
  "done",
  "partial",
  "failed",
  "dead",
  "cancelled",
]);

/** 基础状态中文展示名：任务行徽章 / 历史流水共用，禁止业务文件散落字面量 */
export const JOB_STATE_LABELS: Record<JobBaseState, string> = {
  queued: "排队中",
  running: "运行中",
  paused: "已暂停",
  done: "已完成",
  partial: "部分完成",
  failed: "失败",
  dead: "已挂起",
  cancelled: "已取消",
};
