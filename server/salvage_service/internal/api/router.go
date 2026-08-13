// Package api 装配 salvage_service 的 chi 路由树（含 CORS / 日志中间件）。
//
// 职责: 聚合 health / radar / archive / scavenge / sse 子路由；handler 经 DI 装配。
// 场景: main.go 启动期获取 http.Handler 注入 http.Server。
// 可替换性: 路由前缀由 config 集中管理；Deps 通过构造函数注入，便于测试替换。
package api

import (
	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"github.com/amazing-ike/forge_web/salvage_service/internal/config"
	"github.com/amazing-ike/forge_web/salvage_service/internal/health"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// Deps 是 NewRouter 需要的所有仓储依赖集中入口（避免参数列表膨胀）。
// Radar 段通过 radar.Mount() 单独接入，不在此结构内（避免和别的 lane 抢改）。
type Deps struct {
	Projects *repository.ProjectsRepo
}

// NewRouter 根据 Config + Deps 构建顶层 chi.Router；
// 返回 *chi.Mux 便于调用方继续 Mount 额外 lane（如 radar）。
// *chi.Mux 实现 http.Handler，可直接交给 http.Server。
func NewRouter(cfg *config.Config, deps *Deps) *chi.Mux {
	r := chi.NewRouter()

	// 通用中间件：请求 ID / 真实 IP / 日志 / panic 兜底
	r.Use(chimw.RequestID)
	r.Use(chimw.RealIP)
	r.Use(chimw.Logger)
	r.Use(chimw.Recoverer)

	// CORS：dev 期允许前端 5173；生产可通过 SALVAGE_CORS_ORIGINS 覆盖
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   cfg.CORSOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "Last-Event-ID"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	// 健康检查
	r.Get(config.PrefixHealth, health.Handler())

	// 业务子路由：Radar / Archive / DirScan / SSE 段在 main.go 通过各自 Mount() 单独挂载。

	return r
}
