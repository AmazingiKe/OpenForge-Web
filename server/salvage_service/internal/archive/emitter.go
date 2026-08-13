// Package archive 承载 Archive lane 编排器与文件迁移/校验/清源实现。
//
// 职责: 通过 events.Emitter 抽象 archive 进度事件出口；默认 SlogEmitter 落 slog。
// 场景: Orchestrator / Migrator / Verifier / Cleaner 各阶段通过 emitter 上报进度。
// 可替换性: ProgressEvent / ProgressEmitter 现为 events 包别名，Wave3 由 Hub 接管。
package archive

import (
	"log/slog"
	"time"

	"github.com/amazing-ike/forge_web/salvage_service/internal/events"
)

// 事件类型常量（禁止散落到调用处的字面量）
const (
	EventJobAccepted          = "job_accepted"
	EventLockAcquired         = "lock_acquired"
	EventScanStarted          = "scan_started"
	EventScanDone             = "scan_done"
	EventMigrateStarted       = "migrate_started"
	EventMigrateProgress      = "migrate_progress"
	EventMigrateDone          = "migrate_done"
	EventVerifyStarted        = "verify_started"
	EventVerifyProgress       = "verify_progress"
	EventVerifyDone           = "verify_done"
	EventArchived             = "archived"
	EventSourceDeleteStarted  = "source_delete_started"
	EventSourceDeleteProgress = "source_delete_progress"
	EventSourceDeleted        = "source_deleted"
	EventJobFailed            = "job_failed"
	EventJobCancelled         = "job_cancelled"
)

// LaneArchive 是 archive 通道标识。
const LaneArchive = events.LaneArchive

// ProgressEvent 是 archive 通道对外发出的进度事件载荷（events.Event 别名）。
type ProgressEvent = events.Event

// ProgressEmitter 是进度事件出口抽象（events.Emitter 别名）。
type ProgressEmitter = events.Emitter

// SlogEmitter 默认实现：把事件写到 slog（结构化字段）。
type SlogEmitter struct{}

// NewSlogEmitter 构造默认 emitter。
func NewSlogEmitter() *SlogEmitter {
	return &SlogEmitter{}
}

// Emit 把事件结构化写入 slog（不阻塞调用方）。
func (s *SlogEmitter) Emit(event ProgressEvent) {
	slog.Info("archive progress",
		"type", event.Type,
		"lane", event.Lane,
		"job_id", event.JobID,
		"payload", event.Payload,
		"emitted_at", event.EmittedAt,
	)
}

// newEvent 构造一个 archive 通道事件（统一打时间戳）。
func newEvent(eventType, jobID string, payload map[string]any) ProgressEvent {
	if payload == nil {
		payload = map[string]any{}
	}
	return ProgressEvent{
		Type:      eventType,
		Lane:      LaneArchive,
		JobID:     jobID,
		Payload:   payload,
		EmittedAt: time.Now().UTC(),
	}
}
