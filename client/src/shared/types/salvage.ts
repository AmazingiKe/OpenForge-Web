/**
 * 职责: Salvage 模块（项目打捞）的核心类型契约
 * 场景: 雷达 + Archive lane + Scavenge lane 共享数据形态
 * 可替换性: 后端 salvage_service (Go) 通过 snake_case JSON 返回，前端 shared/api/salvage/* 做 camel 映射后产出本文件类型
 */

// ==================== Project Radar ====================

export type LiveStatus = "in_use" | "active" | "observing" | "idle";

export type SalvageStage =
  | "untouched"
  | "scavenging"
  | "scavenged"
  | "archiving"
  | "archived"
  | "source_deleted"
  | "failed"
  | "orphan_lock";

export interface ProjectEntry {
  id: string;
  code: string;            // ⭐ 项目唯一身份（= 目录名）
  name: string;            // 同 code，保留字段
  path: string;
  active_root: string;
  size_bytes: number;
  file_count: number;
  dir_count: number;
  // size_bytes 是否完整测量；false = indexer 测量超时（未测全），引导手动深扫补精确值
  size_complete: boolean;
  // 未完整测量的截断原因（SIZE_STOP_REASON_LABELS 的 key）；完整测量时为 null
  size_stop_reason: string | null;
  latest_mtime: string;
  has_marker: boolean;
  live_status: LiveStatus;
  in_use_signals: string[];
  salvage_stage: SalvageStage;
  last_action_at: string | null;
  last_scanned_at: string;
  // 手动强制锁定态（manual lane；后端 List 经 LEFT JOIN 补出）
  is_locked?: boolean;
  lock_reason?: string | null;
}

export interface IndexStatus {
  running: boolean;
  last_started_at: string | null;
  last_finished_at: string | null;
  last_duration_seconds: number | null;
  last_scanned_count: number;
  last_partial: boolean;
  next_run_at: string | null;
  total_indexed: number;
  error: string | null;
}

// ==================== Project Composition（构成扫描）====================

/** 单一文件类型（扩展名）聚合 */
export interface FileTypeBucket {
  ext: string;       // 小写扩展名，不含点；"" = 无扩展名；"(其他)" = 折叠尾部
  category: string;  // 大类（image/video/cache/...）
  bytes: number;
  count: number;
}

/** Top N 子目录占比 */
export interface CompositionDirStat {
  rel_path: string;
  size_bytes: number;
  file_count: number;
  size_basis_points: number; // 占总 size 万分位（0-10000）
}

/** 目录树节点（限深快照） */
export interface CompositionTreeNode {
  name: string;
  rel_path: string;
  size_bytes: number;
  file_count: number;
  children?: CompositionTreeNode[];
}

/** size 时间序列采样点 */
export interface SizeHistoryPoint {
  size_bytes: number;
  file_count: number;
  captured_at: string;
}

/** 项目构成完整结果（GET /projects/{id}/composition 响应） */
export interface ProjectComposition {
  salvage_project_id: string;
  total_bytes: number;
  file_count: number;
  dir_count: number;
  file_types: FileTypeBucket[];
  top_dirs: CompositionDirStat[];
  tree: CompositionTreeNode | null;
  partial: boolean;
  stop_reason: string;
  scanned_at: string;
  size_history: SizeHistoryPoint[];
}

// ==================== 多态进度契约（ADR-0005，三 lane 同构） ====================

/** 进度契约：与后端 salvage_scan_jobs / salvage_archive_jobs / salvage_scavenge_scans 进度列 1:1 */
export interface JobProgress {
  progress_percent: number;
  units_done: number;
  /** null = 总数未知（walk 场景） */
  units_total: number | null;
  /** 量化单位：projects / bytes / files */
  unit_label: string;
  /** 当前处理对象（文件相对路径等） */
  progress_current: string | null;
  /** 阶段说明文案（后端中文，直接展示） */
  progress_message: string | null;
}

// ==================== Archive Lane ====================

/** 与后端 domain.JobState 11 态 1:1（唯一真源：后端状态机） */
export type JobStatus =
  | "pending"
  | "locked"
  | "scanning"
  | "migrating"
  | "verifying"
  | "archived"
  | "source_deleting"
  | "source_deleted"
  | "failed"
  | "paused"
  | "cancelled";

export interface ArchiveJob {
  id: string;
  project_id: string;
  /** forge 登记 code（未关联时回退 display_name） */
  project_code: string;
  /** 项目目录名（display_name；后端 JOIN 缺失时回退 source_path 末段） */
  project_name: string;
  source_path: string;
  target_path: string;
  manifest_path: string | null;
  status: JobStatus;
  progress: JobProgress;
  scan_passed: boolean;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string;
}

export interface MigrationLock {
  project_id: string;
  project_path: string;
  job_id: string;
  lane: "archive" | "scavenge";
  owner: string;
  acquired_at: string;
  reason: string | null;
}

// ==================== Scavenge 目录扫描（清扫主线：解耦归档，浅/深扫文件夹）====================

/** 目录扫描深度：浅扫=结构+大小；深扫=结构+大小+扩展名构成 */
export type DirScanDepth = "shallow" | "deep";

/**
 * 清扫删除方式：
 * - trash 软删进各盘自管回收站 / permanent 永久物理删除（不可恢复）：直接指定 targets
 * - rule 规则匹配（name 正则/大小/时间窗）/ smart 智能识别（版本号/缓存目录）：后端按扫描结果集算 targets
 * rule/smart 落地仍走软删可恢复，删前同样过 5 重护栏
 */
export type DeleteMode = "trash" | "permanent" | "rule" | "smart";

/** 规则删除参数；多条件「与」组合（对齐后端 domain.RuleSpec） */
export interface DeleteRuleSpec {
  /** 目录名正则（匹配 name，非全路径） */
  name_pattern?: string;
  /** 大小下限（字节） */
  min_size_bytes?: number;
  /** 大小上限（字节） */
  max_size_bytes?: number;
  /** 闲置天数：latest_child_mtime 早于 now-idle_days 才命中 */
  idle_days?: number;
}

/** 单扩展名聚合（深扫构成） */
export interface ExtStat {
  bytes: number;
  count: number;
}

/** 目录摘要节点（对应后端 salvage_scavenge_dirs 一行；颗粒度到目录） */
export interface DirNode {
  id: string;
  scan_id: string;
  path: string;
  parent_path: string | null;
  name: string;
  depth: number;
  size_bytes: number;
  file_count: number;
  /** 扩展名构成；键=小写扩展名（不含点），""=无扩展名；浅扫为空对象 */
  ext_composition: Record<string, ExtStat>;
  modified_at: string | null;
  latest_child_mtime: string | null;
  created_at_fs: string | null;
  created_at: string;
}

// ==================== 统一任务表 salvage_jobs ====================
// 后端 domain.SalvageJob 的 JSON 形态；snake_case 直接对齐，无映射层（同 ProjectComposition 策略）

/** 任务泳道：四类业务流各占一条 lane */
export type JobLane = "scan" | "archive" | "scavenge" | "composition";

/** 任务种类：随 lane 取值，字面量穷举便于 label 映射；后端可能扩充故保留 string 兜底 */
export type JobKind =
  | "radar_index"
  | "migrate"
  | "source_delete"
  | "scan"
  | "shallow"
  | "deep"
  | "delete"
  | "dir_migrate"     // scavenge：目录整体迁移到另一归档盘
  | "align"           // scavenge：扫描对齐补齐
  | "project_delete"; // scavenge：活动项目删除（移入回收站）

/** 任务状态机；进行中集合见常量 JOB_ACTIVE_STATES（含 paused） */
export type JobBaseState =
  | "queued"
  | "running"
  | "paused"
  | "done"
  | "partial"
  | "failed"
  | "dead"
  | "cancelled";

/** 任务相位：自由文本（后端按 lane 自定义阶段名），不约束字面量 */
export type JobPhase = string;

/** 触发来源 */
export type JobTriggeredBy = "manual" | "auto_loop" | "cron";

export interface SalvageJob {
  id: string;
  lane: JobLane;
  // 后端可能返回字面量外的 kind，保留 string 兜底以容错展示
  kind: JobKind | string;
  salvage_project_id?: string;
  state: JobBaseState;
  phase?: JobPhase;
  triggered_by: JobTriggeredBy;
  triggered_by_user?: string;

  progress_percent: number;
  units_done: number;
  units_total?: number;
  unit_label: string;
  progress_current?: string;
  progress_message?: string;

  started_at: string;
  updated_at: string;
  finished_at?: string;
  error_message?: string;
  partial_reason?: string;

  // JSONB 透传载荷；形态随 lane 而异，调用方按需窄化
  payload: unknown;

  deleted_at?: string;
  created_by?: string;
  created_at: string;

  // 操作溯源（0020）：谁取消 / 谁暂停 / 谁恢复 + 各自时间戳
  cancelled_by?: string;
  cancelled_at?: string;
  paused_by?: string;
  paused_at?: string;
  resumed_by?: string;
  resumed_at?: string;

  // 关联项目快照字段（后端 join 回填，便于列表直接展示）
  project_name?: string;
  project_code?: string;
  project_path?: string;
}

/** resume 端点响应：终结旧行 + 返回重触发提示（前端据此走原 lane 端点从头重跑） */
export interface ResumeJobResponse {
  resumed: boolean;
  parent_job_id: string;
  lane: JobLane;
  kind: JobKind | string;
  salvage_project_id?: string | null;
  payload: unknown;
}

/** pause 端点响应 */
export interface PauseJobResponse {
  paused: boolean;
  job_id: string;
}

/** 列表查询过滤参数（全部可选） */
export interface ListJobsFilter {
  lane?: JobLane;
  kind?: string;
  project_id?: string;
  state?: JobBaseState;
  limit?: number;
  offset?: number;
  include_deleted?: boolean;
}

export interface JobListResponse {
  items: SalvageJob[];
  total: number;
}

export interface CancelJobResponse {
  cancelled: boolean;
  job_id: string;
}
