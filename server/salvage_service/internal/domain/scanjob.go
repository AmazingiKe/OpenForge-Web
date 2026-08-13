// Package domain — ScanJob 模型（雷达扫描任务）
//
// 职责: 描述 scan lane 任务的领域形态 + 状态机枚举 + 进度契约 DTO
//       （物理表已收口 salvage_jobs(lane='scan')，经 ScanJobsRepo facade 暴露此形态）
// 场景: ScanJobsRepo / scanjob.Service / Indexer 共用；HTTP DTO 直接序列化
// 可替换性: 纯数据结构 + 枚举常量；与 archive lane 共享"多态进度契约"理念
package domain

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// ScanJobState 对齐 salvage_jobs.state（scan lane 经 facade 映射）
type ScanJobState string

const (
	ScanJobStateQueued    ScanJobState = "queued"
	ScanJobStateRunning   ScanJobState = "running"
	ScanJobStateDone      ScanJobState = "done"
	ScanJobStatePartial   ScanJobState = "partial"
	ScanJobStateFailed    ScanJobState = "failed"
	ScanJobStateDead      ScanJobState = "dead"
	ScanJobStateCancelled ScanJobState = "cancelled"
)

// ScanJobTrigger 标识触发来源
type ScanJobTrigger string

const (
	ScanJobTriggerManual   ScanJobTrigger = "manual"
	ScanJobTriggerAutoLoop ScanJobTrigger = "auto_loop"
	ScanJobTriggerCron     ScanJobTrigger = "cron"
)

// ScanJobUnitLabel scan lane 永远以"项目数"作为量化单位
const ScanJobUnitLabel = "projects"

// ScavengeScanUnitLabel 清扫/目录扫描以"文件数"作为量化单位（对齐 0011 列默认值）
const ScavengeScanUnitLabel = "files"

// ScanJob 对应 salvage_jobs(lane='scan') facade 一行
type ScanJob struct {
	ID              uuid.UUID      `json:"id"`
	State           ScanJobState   `json:"state"`
	TriggeredBy     ScanJobTrigger `json:"triggered_by"`
	TriggeredByUser *string        `json:"triggered_by_user,omitempty"`

	// 多态进度契约（前端只读这 7 列）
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

	// 扫描特定统计
	ProjectsSeen   int32   `json:"projects_seen"`
	ProjectsNew    int32   `json:"projects_new"`
	ProjectsUpdate int32   `json:"projects_update"`
	Errors         int32   `json:"errors"`
	PartialReason  *string `json:"partial_reason,omitempty"`
	ErrorMessage   *string `json:"error_message,omitempty"`

	Payload json.RawMessage `json:"payload"`
}

// ScanJobProgress 是 UpdateProgress 调用的进度载荷
//
// 职责: 把节流后的进度增量收口；避免向 repo 传 6 个独立参数
// 场景: scanjob.Throttler.Update / Indexer 每完成一个项目调一次
type ScanJobProgress struct {
	UnitsDone       int64
	UnitsTotal      *int64 // 仍允许保持 NULL（Phase 1 未跑完时）
	ProgressPercent int16  // 调用方算好（保留 0-100 钳制由 repo 兜底）
	ProgressCurrent *string
	ProgressMessage *string
}

// ScanJobStats 是 Finalize 时落库的扫描总览统计
type ScanJobStats struct {
	ProjectsSeen   int32
	ProjectsNew    int32
	ProjectsUpdate int32
	Errors         int32
}
