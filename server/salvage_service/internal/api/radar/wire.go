// Package radar (api) — wire
//
// 职责: 提供 Mount() 一次性把 Indexer + LinkResolver + HTTP handler 装上 chi 路由。
// 场景: main.go 调 radarapi.Mount(router, "/api/projects", deps) 完成 radar lane 接入。
// 可替换性: 依赖具体类型（Indexer/LinkResolver），返回结构体给调用方驱动循环。
package radar

import (
	"github.com/go-chi/chi/v5"

	"github.com/amazing-ike/forge_web/salvage_service/internal/audit"
	"github.com/amazing-ike/forge_web/salvage_service/internal/lock"
	"github.com/amazing-ike/forge_web/salvage_service/internal/radar"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
	"github.com/amazing-ike/forge_web/salvage_service/internal/scanjob"
)

// SetupDeps 是 Mount 需要的外部依赖。
type SetupDeps struct {
	Projects    *repository.ProjectsRepo
	Audit       *audit.Logger
	Locks       *lock.Service // 项目级手动锁定（manual lane）；透传到 handler.Deps
	Emitter     radar.ProgressEmitter
	IndexerCfg  radar.IndexerConfig
	ScanJobs    *scanjob.Service // 可选；nil 时 Indexer 退化为旧 SSE-only 路径

	// 构成扫描（truenas 未配置时 Composition 为 nil → 端点 503）
	Composition *radar.CompositionService
	DirStats    *repository.ProjectDirStatsRepo
	SizeHistory *repository.ProjectSizeHistoryRepo

	// 活动项目删除（回收站）依赖：统一任务表 + 回收站目录名（cfg.ScavengeQuarantineDir）
	Jobs         *repository.JobsRepo
	TrashDirName string
}

// SetupResult 是 Mount 的产物（main.go 拿 Indexer 启动 RunLoop）。
type SetupResult struct {
	Indexer *radar.Indexer
}

// Mount 在指定挂载点（如 /api/projects）上挂 radar 子路由，并返回 Indexer 供调用方启动循环。
func Mount(r chi.Router, mountPath string, deps SetupDeps) SetupResult {
	indexer := radar.NewIndexer(deps.Projects, deps.Audit, deps.Emitter, deps.IndexerCfg, deps.ScanJobs)

	// 活动项目删除：Jobs / Locks 齐备才装配（缺失 → 端点 503）
	var projectDelete *radar.ProjectDeleteService
	if deps.Jobs != nil && deps.Locks != nil {
		projectDelete = radar.NewProjectDeleteService(radar.ProjectDeleteDeps{
			Jobs:         deps.Jobs,
			Projects:     deps.Projects,
			Locks:        deps.Locks,
			TrashDirName: deps.TrashDirName,
		})
	}

	handler := NewHandler(&Deps{
		Projects:      deps.Projects,
		Indexer:       indexer,
		ScanJobs:      deps.ScanJobs,
		Audit:         deps.Audit,
		Locks:         deps.Locks,
		Composition:   deps.Composition,
		DirStats:      deps.DirStats,
		SizeHistory:   deps.SizeHistory,
		ProjectDelete: projectDelete,
	})
	r.Mount(mountPath, handler.Routes())

	return SetupResult{Indexer: indexer}
}
