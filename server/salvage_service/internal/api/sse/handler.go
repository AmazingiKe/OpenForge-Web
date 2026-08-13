// Package sseapi 提供 /sse/* 端点的 HTTP handler。
//
// 职责: 订阅 events.Hub，按过滤器把事件以 SSE 格式推送给客户端；处理心跳与连接关闭。
// 场景: 前端 EventSource 订阅 /sse/projects、/sse/archive/{job_id}、/sse/scavenge/{scan_id}。
// 可替换性: 仅依赖 events.Hub 与 internal/sse writer，可平滑替换底层推流实现。
package sseapi

import (
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/amazing-ike/forge_web/salvage_service/internal/events"
	"github.com/amazing-ike/forge_web/salvage_service/internal/sse"
)

// 心跳与路径参数常量（禁止散落到 handler 内字面量）。
const (
	keepaliveInterval = 25 * time.Second
	pathParamJobID    = "job_id"
	pathParamScanID   = "scan_id"
	headerLastEventID = "Last-Event-ID"
	keepaliveComment  = ": keepalive\n\n"
)

// Handler 持有 Hub 引用，按路由分发到不同过滤器。
type Handler struct {
	hub *events.Hub
}

// NewHandler 构造 SSE handler。
func NewHandler(hub *events.Hub) *Handler {
	return &Handler{hub: hub}
}

// ProjectsStream 推送 radar lane 全部事件。
func (h *Handler) ProjectsStream(w http.ResponseWriter, r *http.Request) {
	h.handleStream(w, r, events.EventFilter{Lane: events.LaneRadar})
}

// ArchiveStream 推送指定 job_id 的 archive 事件。
func (h *Handler) ArchiveStream(w http.ResponseWriter, r *http.Request) {
	jobID := chi.URLParam(r, pathParamJobID)
	h.handleStream(w, r, events.EventFilter{Lane: events.LaneArchive, JobID: jobID})
}

// ScavengeStream 推送指定 scan_id 的 scavenge 事件。
func (h *Handler) ScavengeStream(w http.ResponseWriter, r *http.Request) {
	scanID := chi.URLParam(r, pathParamScanID)
	h.handleStream(w, r, events.EventFilter{Lane: events.LaneScavenge, JobID: scanID})
}

// HostMetricsStream 推送 TrueNAS 项目盘实时监控（lane=system, type=host_metrics）。
func (h *Handler) HostMetricsStream(w http.ResponseWriter, r *http.Request) {
	h.handleStream(w, r, events.EventFilter{Lane: events.LaneSystem, Types: []string{"host_metrics"}})
}

// AllStream 推送所有事件（调试用）。
func (h *Handler) AllStream(w http.ResponseWriter, r *http.Request) {
	h.handleStream(w, r, events.EventFilter{})
}

// handleStream 是订阅 + SSE 推送的核心循环。
func (h *Handler) handleStream(w http.ResponseWriter, r *http.Request, filter events.EventFilter) {
	if lastID := r.Header.Get(headerLastEventID); lastID != "" {
		slog.Warn("sse replay not implemented yet",
			"last_event_id", lastID,
			"lane", filter.Lane,
			"job_id", filter.JobID,
		)
	}

	if err := sse.PrepareHeaders(w); err != nil {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}

	sub, cancel := h.hub.Subscribe(filter)
	defer cancel()

	ticker := time.NewTicker(keepaliveInterval)
	defer ticker.Stop()

	ctx := r.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case evt, ok := <-sub.Ch:
			if !ok {
				return
			}
			if err := sse.SendEvent(w, evt.Type, evt); err != nil {
				slog.Warn("sse send failed", "err", err, "lane", evt.Lane)
				return
			}
		case <-ticker.C:
			if _, err := fmt.Fprint(w, keepaliveComment); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}
