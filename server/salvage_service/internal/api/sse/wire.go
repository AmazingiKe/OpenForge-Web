// Package sseapi — 路由装配。
//
// 职责: 把 SSE handler 挂到 chi 路由树（/sse/projects、/sse/archive/{job_id}、/sse/scavenge/{scan_id}）。
// 场景: main.go 创建 Hub 后调用 Mount 接入。
// 可替换性: Mount 函数纯装配，允许后续按 lane 拆分多文件挂载。
package sseapi

import (
	"github.com/go-chi/chi/v5"

	"github.com/amazing-ike/forge_web/salvage_service/internal/events"
)

// 路由路径（禁止散落到调用处的字面量）。
// 统一进 /api/v1 命名空间，与 REST 端点对齐
const (
	sseBase       = "/api/v1/sse"
	routeProjects    = sseBase + "/projects"
	routeArchive     = sseBase + "/archive/{job_id}"
	routeScavenge    = sseBase + "/scavenge/{scan_id}"
	routeHostMetrics = sseBase + "/host-metrics" // TrueNAS 项目盘实时监控
	routeAll         = sseBase + "/all"
)

// Mount 把 SSE 端点挂载到指定 router。
// allowAllChannel = true 时额外开放 /sse/all 调试端点。
func Mount(r chi.Router, hub *events.Hub, allowAllChannel bool) {
	h := NewHandler(hub)
	r.Get(routeProjects, h.ProjectsStream)
	r.Get(routeArchive, h.ArchiveStream)
	r.Get(routeScavenge, h.ScavengeStream)
	r.Get(routeHostMetrics, h.HostMetricsStream)
	if allowAllChannel {
		r.Get(routeAll, h.AllStream)
	}
}
