// Package events 提供 Salvage 跨 lane 的通用进度事件载荷与 Emitter 抽象。
//
// 职责: 收口 radar / archive / scavenge 三条 lane 重复定义的 ProgressEvent。
// 场景: Indexer / Orchestrator / Scanner / Executor 统一吐出 Event；SSE Hub 订阅分发。
// 可替换性: Emitter 接口窄、Payload 用 map[string]any，便于替换为 channel / SSE / Kafka。
package events

import "time"

// Lane 通道字符串常量（对齐 audit lane）。
const (
	LaneRadar    = "radar"
	LaneArchive  = "archive"
	LaneScavenge = "scavenge"
	LaneSystem   = "system"
)

// Event 是跨 lane 通用的进度事件载荷。
type Event struct {
	Type      string         `json:"type"`              // 事件类型，例如 scan_progress
	Lane      string         `json:"lane"`              // lane 标识
	JobID     string         `json:"job_id"`            // job/scan/active_root 标识
	Payload   map[string]any `json:"payload,omitempty"` // 业务附加字段
	EmittedAt time.Time      `json:"emitted_at"`        // 事件产生时间 UTC
}

// Emitter 是事件出口抽象（Hub 与 SlogEmitter 均实现此接口）。
type Emitter interface {
	Emit(event Event)
}
