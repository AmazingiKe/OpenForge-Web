// Package domain 承载 Salvage 业务模型（与架构文档 §4 对齐）。
//
// 职责: 定义 ProjectEntry / LiveStatus / SalvageStage / Link / Snapshot / Lock / AuditEvent 等核心类型。
// 场景: 雷达 API 出参、Repository 出入参、SSE 推送载荷。
// 可替换性: 纯数据结构 + 枚举常量；可平滑替换为 sqlc 生成类型。
package domain

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// LiveStatus 表示项目"活性"维度（从 mtime / 文件锁 / 进程占用推断）。
type LiveStatus string

const (
	LiveStatusActive    LiveStatus = "active"
	LiveStatusObserving LiveStatus = "observing"
	LiveStatusIdle      LiveStatus = "idle"
	LiveStatusInUse     LiveStatus = "in_use"
)

// SalvageStage 是雷达聚合阶段（持久化字段 salvage_stage 对应）。
type SalvageStage string

const (
	SalvageStageUntouched     SalvageStage = "untouched"
	SalvageStageScavenging    SalvageStage = "scavenging"
	SalvageStageScavenged     SalvageStage = "scavenged"
	SalvageStageArchiving     SalvageStage = "archiving"
	SalvageStageArchived      SalvageStage = "archived"
	SalvageStageSourceDeleted SalvageStage = "source_deleted"
	SalvageStageFailed        SalvageStage = "failed"
	SalvageStageOrphanLock    SalvageStage = "orphan_lock"
)

// PresenceStatus 表示项目在盘上的"存在性"维度（与 LiveStatus 活性正交）。
// present  → 本轮扫到，盘上存在
// missing  → 连续扫不到（宽限期内，列表仍可见）
// soft_deleted → 达宽限阈值，软删隐藏（永不物理删除，可恢复 / 审计）
type PresenceStatus string

const (
	PresencePresent     PresenceStatus = "present"
	PresenceMissing     PresenceStatus = "missing"
	PresenceSoftDeleted PresenceStatus = "soft_deleted"
)

// ScanSnapshot 是雷达索引器每轮刷新写回的快照切片。
type ScanSnapshot struct {
	SizeBytes     int64           `json:"size_bytes"`
	FileCount     int32           `json:"file_count"`
	DirCount      int32           `json:"dir_count"`
	LatestMtime   *time.Time      `json:"latest_mtime,omitempty"`
	HasMarker     bool            `json:"has_marker"`
	LiveStatus    LiveStatus      `json:"live_status"`
	InUseSignals  json.RawMessage `json:"in_use_signals"`
	LastScannedAt time.Time       `json:"last_scanned_at"`
}

// ProjectEntry 对应 salvage_projects 表的完整快照。
type ProjectEntry struct {
	ID           uuid.UUID       `json:"id"`
	Path         string          `json:"path"`
	ActiveRoot   string          `json:"active_root"`
	DisplayName  string          `json:"display_name"`
	SizeBytes    int64           `json:"size_bytes"`
	FileCount    int32           `json:"file_count"`
	DirCount     int32           `json:"dir_count"`
	// SizeComplete 标记 size_bytes 是否完整测量；indexer 超时只更新活性时为 false
	SizeComplete bool            `json:"size_complete"`
	// SizeStopReason 是最近一次未完整测量的截断原因（budget_exceeded / max_rpc /
	// depth_truncated / ctx_cancel / per_project_budget）；完整测量时为 nil
	SizeStopReason *string        `json:"size_stop_reason,omitempty"`
	LatestMtime  *time.Time      `json:"latest_mtime,omitempty"`
	HasMarker    bool            `json:"has_marker"`
	LiveStatus   LiveStatus      `json:"live_status"`
	SalvageStage SalvageStage    `json:"salvage_stage"`
	InUseSignals json.RawMessage `json:"in_use_signals"`

	// 存在性维度（盘上是否还在；与 LiveStatus 正交）
	PresenceStatus PresenceStatus `json:"presence_status"`
	MissingSince   *time.Time     `json:"missing_since,omitempty"`
	MissingStreak  int32          `json:"missing_streak"`
	SoftDeletedAt  *time.Time     `json:"soft_deleted_at,omitempty"`

	LastScannedAt time.Time  `json:"last_scanned_at"`
	LastActionAt  *time.Time `json:"last_action_at,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`

	// 手动锁定态（来自 salvage_project_locks lane='manual' 的 LEFT JOIN；无锁时 false / nil）
	IsLocked   bool    `json:"is_locked"`
	LockReason *string `json:"lock_reason"`
}

// ProjectListFilter 是 ProjectsRepo.List 的过滤条件载体。
type ProjectListFilter struct {
	ActiveRoot   *string
	LiveStatus   *LiveStatus
	SalvageStage *SalvageStage
	// IncludeSoftDeleted 为 true 时不过滤软删项目（运维查已消失项目用）；默认 false 隐藏
	IncludeSoftDeleted bool
	Limit              int32
	Offset             int32
}

// LockLane 是项目级互斥锁的车道（archive / scavenge 二选一）。
type LockLane string

const (
	LockLaneArchive  LockLane = "archive"
	LockLaneScavenge LockLane = "scavenge"
	// LockLaneManual 是用户手动强制锁定（不绑 job，永久持有直到手动解锁）。
	LockLaneManual LockLane = "manual"
)

// Lock 对应 salvage_project_locks 表。
type Lock struct {
	ID               uuid.UUID  `json:"id"`
	SalvageProjectID uuid.UUID  `json:"salvage_project_id"`
	Lane             LockLane   `json:"lane"`
	JobID            *uuid.UUID `json:"job_id,omitempty"`
	Owner            string     `json:"owner"`
	Reason           *string    `json:"reason,omitempty"`
	AcquiredAt       time.Time  `json:"acquired_at"`
	ExpiresAt        *time.Time `json:"expires_at,omitempty"`
}

// AuditLane 是审计事件的车道（含 system / radar）。
type AuditLane string

const (
	AuditLaneRadar    AuditLane = "radar"
	AuditLaneArchive  AuditLane = "archive"
	AuditLaneScavenge AuditLane = "scavenge"
	AuditLaneSystem   AuditLane = "system"
)

// AuditEvent 对应 salvage_audit_log 表。
type AuditEvent struct {
	ID               int64           `json:"id"`
	OccurredAt       time.Time       `json:"occurred_at"`
	Actor            *string         `json:"actor,omitempty"`
	Lane             *AuditLane      `json:"lane,omitempty"`
	EventType        string          `json:"event_type"`
	SalvageProjectID *uuid.UUID      `json:"salvage_project_id,omitempty"`
	RelatedID        *uuid.UUID      `json:"related_id,omitempty"`
	Payload          json.RawMessage `json:"payload"`
}
