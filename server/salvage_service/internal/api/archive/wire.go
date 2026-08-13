// Package archive — Wire
//
// 职责: 暴露 Mount 函数：装配 Orchestrator + HTTP Handler 并挂到 chi.Router。
// 场景: cmd/main.go 调一行 archive.Mount(r, deps)；规避 main.go 与 radar 改动冲突。
// 可替换性: Deps 结构体形式集中入参，未来加字段不破坏调用方。
package archive

import (
	"context"
	"log/slog"

	"github.com/go-chi/chi/v5"

	"github.com/amazing-ike/forge_web/salvage_service/internal/archive"
	"github.com/amazing-ike/forge_web/salvage_service/internal/audit"
	"github.com/amazing-ike/forge_web/salvage_service/internal/config"
	"github.com/amazing-ike/forge_web/salvage_service/internal/lock"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// MountDeps 是 Mount 所需依赖集（避免参数膨胀）。
type MountDeps struct {
	JobsRepo *repository.JobsRepo
	ProjRepo *repository.ProjectsRepo
	LockSvc  *lock.Service
	Auditor  *audit.Logger
	Emitter  archive.ProgressEmitter
	Config   *archive.Config
	Liveness config.JobLivenessConfig
	Prefix   string
}

// Mount 装配 Orchestrator 并挂载子路由；返回 Orchestrator 引用便于 ResumePending。
func Mount(r chi.Router, deps *MountDeps) *archive.Orchestrator {
	orch := archive.NewOrchestrator(
		deps.JobsRepo, deps.ProjRepo, deps.LockSvc,
		deps.Auditor, deps.Emitter, deps.Config, deps.Liveness,
	)
	handler := NewHandler(deps.JobsRepo, orch)
	r.Mount(deps.Prefix, handler.Routes())
	return orch
}

// StartResume 启动期异步扫一遍中间态 job 标记 paused（防止崩溃悬挂）。
func StartResume(ctx context.Context, orch *archive.Orchestrator) {
	go func() {
		if err := orch.ResumePending(ctx); err != nil {
			slog.Warn("archive resume pending failed", "err", err)
		}
	}()
}
