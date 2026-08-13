// Package domain — SalvageJob 统一任务模型（salvage_jobs 单基表）
//
// 职责: 描述 salvage_jobs 表的领域形态 —— 用 lane/kind 区分四类任务，
//       用 state(横切生命周期) + phase(纵向工序) 正交表达状态机。
// 场景: JobsRepo 唯一出入参；统一 /jobs HTTP 端点 DTO；四 lane 共用。
// 可替换性: lane 私有字段全进 payload，新增 lane 只加 JobLane/JobKind 常量即可。
package domain

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// JobLane 任务大类
type JobLane string

const (
	JobLaneScan        JobLane = "scan"        // 雷达全局索引
	JobLaneArchive     JobLane = "archive"     // 归档迁移 / 清源
	JobLaneScavenge    JobLane = "scavenge"    // 清扫扫描
	JobLaneComposition JobLane = "composition" // 构成扫描（浅 / 深）
)

// JobKind lane 内细分动作（与 0015 复合 CHECK 对齐）
type JobKind string

const (
	JobKindRadarIndex         JobKind = "radar_index"   // scan
	JobKindMigrate            JobKind = "migrate"        // archive 归档迁移
	JobKindSourceDelete       JobKind = "source_delete"  // archive 清源（独立行）
	JobKindScavengeScan       JobKind = "scan"           // scavenge 清扫扫描
	JobKindCompositionShallow JobKind = "shallow"        // composition 快速扫描（文件夹+大小）
	JobKindCompositionDeep    JobKind = "deep"           // composition 深度组成扫描
	JobKindProjectDelete      JobKind = "project_delete" // scavenge 活动项目删除（移入回收站）
)

// ProjectDeleteUnitLabel 活动项目删除以「项目数」作为进度量化单位（单项目任务，0/1 → done）。
const ProjectDeleteUnitLabel = "projects"

// JobBaseState 统一基础状态机（8 态，横切生命周期；对齐 0015 state CHECK）
type JobBaseState string

const (
	BaseStateQueued    JobBaseState = "queued"
	BaseStateRunning   JobBaseState = "running"
	BaseStatePaused    JobBaseState = "paused"
	BaseStateDone      JobBaseState = "done"
	BaseStatePartial   JobBaseState = "partial"
	BaseStateFailed    JobBaseState = "failed"
	BaseStateDead      JobBaseState = "dead"
	BaseStateCancelled JobBaseState = "cancelled"
)

// JobPhase 工序细分副轴（纵向，仅 running 期有意义）
type JobPhase string

const (
	PhaseLocked         JobPhase = "locked"
	PhaseScanning       JobPhase = "scanning"
	PhaseMigrating      JobPhase = "migrating"
	PhaseVerifying      JobPhase = "verifying"
	PhaseSourceDeleting JobPhase = "source_deleting"
	PhaseExecuting      JobPhase = "executing"
)

// inflightStates 是"进行中"状态集合：心跳/进度守卫、单例、sweep 共用唯一定义
var inflightStates = map[JobBaseState]struct{}{
	BaseStateQueued:  {},
	BaseStateRunning: {},
	BaseStatePaused:  {},
}

// terminalStates 是终态集合：软删除前置守卫共用
var terminalStates = map[JobBaseState]struct{}{
	BaseStateDone:      {},
	BaseStatePartial:   {},
	BaseStateFailed:    {},
	BaseStateDead:      {},
	BaseStateCancelled: {},
}

// IsInflight 判断状态是否进行中（queued/running/paused）
func (s JobBaseState) IsInflight() bool {
	_, ok := inflightStates[s]
	return ok
}

// IsTerminal 判断状态是否终态（done/partial/failed/dead/cancelled）
func (s JobBaseState) IsTerminal() bool {
	_, ok := terminalStates[s]
	return ok
}

// SalvageJob 对应 salvage_jobs 表一行
type SalvageJob struct {
	ID               uuid.UUID    `json:"id"`
	Lane             JobLane      `json:"lane"`
	Kind             JobKind      `json:"kind"`
	SalvageProjectID *uuid.UUID   `json:"salvage_project_id,omitempty"`
	State            JobBaseState `json:"state"`
	Phase            *JobPhase    `json:"phase,omitempty"`

	TriggeredBy     ScanJobTrigger `json:"triggered_by"`
	TriggeredByUser *string        `json:"triggered_by_user,omitempty"`

	// 多态进度契约 7 列（前端唯一读取面）
	ProgressPercent int16   `json:"progress_percent"`
	UnitsDone       int64   `json:"units_done"`
	UnitsTotal      *int64  `json:"units_total,omitempty"`
	UnitLabel       string  `json:"unit_label"`
	ProgressCurrent *string `json:"progress_current,omitempty"`
	ProgressMessage *string `json:"progress_message,omitempty"`

	// 判活三件套
	StartedAt  time.Time  `json:"started_at"`
	UpdatedAt  time.Time  `json:"updated_at"`
	FinishedAt *time.Time `json:"finished_at,omitempty"`

	ErrorMessage  *string `json:"error_message,omitempty"`
	PartialReason *string `json:"partial_reason,omitempty"`

	Payload   json.RawMessage `json:"payload"`
	DeletedAt *time.Time      `json:"deleted_at,omitempty"`
	CreatedBy *string         `json:"created_by,omitempty"`
	CreatedAt time.Time       `json:"created_at"`

	// 操作溯源（0017）：谁取消 / 谁暂停 / 谁恢复 + 各自时间戳
	CancelledBy *string    `json:"cancelled_by,omitempty"`
	CancelledAt *time.Time `json:"cancelled_at,omitempty"`
	PausedBy    *string    `json:"paused_by,omitempty"`
	PausedAt    *time.Time `json:"paused_at,omitempty"`
	ResumedBy   *string    `json:"resumed_by,omitempty"`
	ResumedAt   *time.Time `json:"resumed_at,omitempty"`

	// 关联项目只读展示（LEFT JOIN salvage_projects 带出，不落本表）
	ProjectName *string `json:"project_name,omitempty"`
	ProjectCode *string `json:"project_code,omitempty"`
	ProjectPath *string `json:"project_path,omitempty"`
}

// JobActorAction 标识写溯源列的动作语义；cancel/pause/resume 各写一对(by, at)列。
type JobActorAction string

const (
	JobActionCancel JobActorAction = "cancel"
	JobActionPause  JobActorAction = "pause"
	JobActionResume JobActorAction = "resume"
)

// SalvageJobInsert 是 JobsRepo.Insert 的入参（lane 私有字段已序列化进 Payload）
type SalvageJobInsert struct {
	Lane             JobLane
	Kind             JobKind
	SalvageProjectID *uuid.UUID
	TriggeredBy      ScanJobTrigger
	TriggeredByUser  *string
	UnitLabel        string
	CreatedBy        *string
	Payload          json.RawMessage
}

// SalvageJobListFilter 是 JobsRepo.List 的过滤条件；默认排除软删行
type SalvageJobListFilter struct {
	Lane             *JobLane
	Kind             *JobKind
	SalvageProjectID *uuid.UUID
	State            *JobBaseState
	IncludeDeleted   bool
	Limit            int32
	Offset           int32
}
