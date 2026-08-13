// Package radar 承载项目雷达扫描与 Forge 项目关联解析。
//
// 职责: 通过 events.Emitter 抽象进度事件出口；默认 SlogEmitter 落 slog，Wave3 由 events.Hub 取代。
// 场景: Indexer 扫描进度、LinkResolver 关联结果统一通过 emitter 上报。
// 可替换性: ProgressEvent / ProgressEmitter 现为 events 包别名，调用方保持兼容。
package radar

import (
	"log/slog"
	"time"

	"github.com/amazing-ike/forge_web/salvage_service/internal/events"
)

// 事件类型常量（禁止散落到调用处的字面量）
const (
	EventScanStarted    = "scan_started"
	EventScanProgress   = "scan_progress"
	EventScanDone       = "scan_done"
	EventScanPartial    = "scan_partial"
	EventProjectIndexed = "project_indexed"

	// 构成扫描事件（单项目 JobID=projectID；全局 JobID=composition-all）
	EventCompositionStarted     = "composition_started"
	EventCompositionProgress    = "composition_progress"
	EventCompositionDone        = "composition_done"
	EventCompositionFailed      = "composition_failed"
	EventCompositionAllStarted  = "composition_all_started"
	EventCompositionAllProgress = "composition_all_progress"
	EventCompositionAllDone     = "composition_all_done"
)

// CompositionAllJobID 是全局构成扫描在 SSE 通道里的固定 JobID。
const CompositionAllJobID = "composition-all"

// LaneRadar 是 radar 通道标识（与 audit lane 字符串保持一致）
const LaneRadar = events.LaneRadar

// ProgressEvent 是雷达通道对外发出的进度事件载荷（events.Event 别名）。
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
	slog.Info("radar progress",
		"type", event.Type,
		"lane", event.Lane,
		"job_id", event.JobID,
		"payload", event.Payload,
		"emitted_at", event.EmittedAt,
	)
}

// newEvent 构造一个 radar 通道事件（统一打时间戳）。
func newEvent(eventType, jobID string, payload map[string]any) ProgressEvent {
	return ProgressEvent{
		Type:      eventType,
		Lane:      LaneRadar,
		JobID:     jobID,
		Payload:   payload,
		EmittedAt: time.Now().UTC(),
	}
}
