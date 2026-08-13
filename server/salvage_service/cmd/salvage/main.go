// Command salvage 是 salvage_service 的可执行入口。
//
// 职责: 装配 Config → DB Pool → Migrations → Repositories → Router → http.Server。
// 场景: 独立部署进程（默认 :9870），与 forge_server / wecom_service 平级。
// 可替换性: 入口纯装配，无业务逻辑；可替换为 cobra 风格多子命令。
package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/amazing-ike/forge_web/salvage_service/internal/api"
	archiveapi "github.com/amazing-ike/forge_web/salvage_service/internal/api/archive"
	configapi "github.com/amazing-ike/forge_web/salvage_service/internal/api/config"
	dirscanapi "github.com/amazing-ike/forge_web/salvage_service/internal/api/dirscan"
	jobsapi "github.com/amazing-ike/forge_web/salvage_service/internal/api/jobs"
	radarapi "github.com/amazing-ike/forge_web/salvage_service/internal/api/radar"
	sseapi "github.com/amazing-ike/forge_web/salvage_service/internal/api/sse"
	"github.com/amazing-ike/forge_web/salvage_service/internal/archive"
	"github.com/amazing-ike/forge_web/salvage_service/internal/audit"
	"github.com/amazing-ike/forge_web/salvage_service/internal/config"
	"github.com/amazing-ike/forge_web/salvage_service/internal/db"
	"github.com/amazing-ike/forge_web/salvage_service/internal/dirscan"
	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/events"
	"github.com/amazing-ike/forge_web/salvage_service/internal/filelock"
	"github.com/amazing-ike/forge_web/salvage_service/internal/lock"
	"github.com/amazing-ike/forge_web/salvage_service/internal/radar"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
	"github.com/amazing-ike/forge_web/salvage_service/internal/scanjob"
	"github.com/amazing-ike/forge_web/salvage_service/internal/truenas"
	"github.com/go-chi/chi/v5"
	"github.com/joho/godotenv"
)

// envCandidates 是启动时按顺序尝试加载的 .env 路径
// 与 forge_server / wecom_service 共享 server/.env；存在覆盖关系遵守 godotenv 默认（首次设置生效）
var envCandidates = []string{
	"../.env",    // 从 server/salvage_service 启动时
	"../../.env", // 从 server/salvage_service/cmd/salvage 启动时
	".env",       // 当前目录兜底
}

// 启动 / 停机预算（秒）
const (
	bootstrapTimeout = 30 * time.Second
	shutdownTimeout  = 5 * time.Second
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	// 自动加载 .env（不存在不报错；进程已有的 env 优先级最高）
	for _, p := range envCandidates {
		if err := godotenv.Load(p); err == nil {
			logger.Info("dotenv loaded", "path", p)
			break
		}
	}

	cfg, err := config.Load()
	if err != nil {
		logger.Error("load config failed", "err", err)
		os.Exit(1)
	}

	// 1. DB pool
	bootCtx, bootCancel := context.WithTimeout(context.Background(), bootstrapTimeout)
	defer bootCancel()

	pool, err := db.NewPool(bootCtx, cfg.DatabaseURL)
	if err != nil {
		logger.Error("connect database failed", "err", err)
		os.Exit(1)
	}
	defer pool.Close()
	logger.Info("database pool ready")

	// 2. Migrations（已最新版本时幂等）
	if err := db.RunMigrations(bootCtx, cfg.DatabaseURL, cfg.MigrationsDir); err != nil {
		logger.Error("apply migrations failed", "err", err, "dir", cfg.MigrationsDir)
		os.Exit(1)
	}
	logger.Info("migrations up to date")

	// 3. Repositories
	projectsRepo := repository.NewProjectsRepo(pool)
	auditRepo := repository.NewAuditLogRepo(pool)
	locksRepo := repository.NewLocksRepo(pool)
	auditLogger := audit.New(auditRepo)
	lockSvc := lock.NewService(locksRepo)
	scanJobsRepo := repository.NewScanJobsRepo(pool)
	jobsRepo := repository.NewJobsRepo(pool)                  // 统一任务表（salvage_jobs）入口
	scavengeDirsRepo := repository.NewScavengeDirsRepo(pool)  // 目录扫描摘要（清扫重做·阶段一）
	dirStatsRepo := repository.NewProjectDirStatsRepo(pool)
	sizeHistoryRepo := repository.NewProjectSizeHistoryRepo(pool)
	excludedNamesRepo := repository.NewExcludedNamesRepo(pool)

	// NAS 文件锁（运维可见层）：scan 锁全局唯一，archive/scavenge 锁按项目
	// 启动期清一次 stale 锁（崩溃恢复）
	scanLocker := filelock.New(cfg.MetadataRoot)
	if cleaned, sweepErr := scanLocker.SweepStale(); sweepErr != nil {
		logger.Warn("sweep stale locks at boot failed", "err", sweepErr)
	} else if len(cleaned) > 0 {
		logger.Info("cleaned stale locks at boot", "count", len(cleaned), "names", cleaned)
	}

	scanJobsSvc := scanjob.NewService(
		scanJobsRepo,
		cfg.JobLiveness(),
		scanLocker,
		time.Duration(cfg.ScanLockTTLSec)*time.Second,
	)
	activeRootsRepo := repository.NewActiveRootsRepo(pool)
	archiveTargetsRepo := repository.NewArchiveTargetsRepo(pool)
	settingsRepo := repository.NewSettingsRepo(pool)

	// 动态根目录：DB 优先（Settings 改完立即生效）；DB 为空时 fallback 到 env SALVAGE_ACTIVE_ROOTS
	rootsProvider := func(ctx context.Context) ([]string, error) {
		items, listErr := activeRootsRepo.List(ctx, true) // enabled=true
		if listErr != nil {
			logger.Warn("list active_roots from DB failed, fallback to env", "err", listErr)
			return cfg.ActiveRoots, nil
		}
		out := make([]string, 0, len(items))
		for _, it := range items {
			out = append(out, it.Path)
		}
		if len(out) == 0 {
			return cfg.ActiveRoots, nil
		}
		return out, nil
	}

	// 动态扫描预算：settings 表 scan_budgets 优先，缺失/坏值回落 domain 默认（改设置即时生效，不重启）
	budgetsProvider := func(ctx context.Context) domain.ScanBudgets {
		setting, getErr := settingsRepo.Get(ctx, domain.SettingKeyScanBudgets)
		if getErr != nil {
			if !errors.Is(getErr, repository.ErrNotFound) {
				logger.Warn("load scan_budgets from settings failed, fallback to defaults", "err", getErr)
			}
			return domain.ScanBudgets{}.WithDefaults()
		}
		var budgets domain.ScanBudgets
		if unmarshalErr := json.Unmarshal(setting.Value, &budgets); unmarshalErr != nil {
			logger.Warn("parse scan_budgets setting failed, fallback to defaults", "err", unmarshalErr)
			return domain.ScanBudgets{}.WithDefaults()
		}
		return budgets.WithDefaults()
	}

	deps := &api.Deps{
		Projects: projectsRepo,
	}

	// 4. HTTP server
	router := api.NewRouter(cfg, deps)

	// 4.0 事件总线：三条 lane 共享同一个 Hub；slog fallback 兼容旧 SlogEmitter 行为
	hub := events.NewHub(
		events.WithBufSize(cfg.SSEBufferSize),
		events.WithSlogFallback(true),
		events.WithLogger(logger),
	)

	// 4.0.0 配置 API：active-roots / archive-targets / settings KV / excluded-names
	configHandler := configapi.NewHandler(activeRootsRepo, archiveTargetsRepo, settingsRepo, excludedNamesRepo)
	router.Route(config.APIVersionBase+"/active-roots", configHandler.MountActiveRoots)
	router.Route(config.APIVersionBase+"/archive-targets", configHandler.MountArchiveTargets)
	router.Route(config.APIVersionBase+"/settings", configHandler.MountSettings)
	router.Route(config.APIVersionBase+"/excluded-names", configHandler.MountExcludedNames)
	logger.Info("config api mounted", "path", config.APIVersionBase,
		"routes", "active-roots,archive-targets,settings,excluded-names")

	// 4.0.1 SSE 端点装配
	sseapi.Mount(router, hub, cfg.SSEAllowAllChannel)
	logger.Info("sse endpoints mounted",
		"buffer_size", cfg.SSEBufferSize,
		"allow_all_channel", cfg.SSEAllowAllChannel,
	)

	// 4.0.2 构成扫描服务（TrueNAS 未配置时为 nil → 相关端点 503）
	var compositionSvc *radar.CompositionService
	if cfg.TrueNASEnabled() {
		listerFactory := radar.NewTrueNASListerFactory(truenas.ClientOptions{
			URL:       cfg.TrueNASWSURL,
			APIKey:    cfg.TrueNASAPIKey,
			VerifyTLS: cfg.TrueNASVerifyTLS,
			Logger:    logger,
		}, logger)
		compositionSvc = radar.NewCompositionService(radar.CompositionDeps{
			Jobs:              jobsRepo,
			Projects:          projectsRepo,
			DirStats:          dirStatsRepo,
			SizeHistory:       sizeHistoryRepo,
			Factory:           listerFactory,
			Scanner:           radar.NewCompositionScanner(radar.CompositionConfig{Concurrency: cfg.CompositionConcurrency}),
			Budgets:           budgetsProvider,
			Emitter:           hub,
			TranslateNAS:      cfg.TranslateToNAS,
			HeartbeatInterval: cfg.JobLiveness().HeartbeatInterval,
			Logger:            logger,
		})
		logger.Info("composition scan enabled",
			"concurrency", cfg.CompositionConcurrency,
			"path_mappings", len(cfg.NASPathMappings),
		)
	} else {
		logger.Info("composition scan disabled (truenas not configured)")
	}

	// 4.0.4 清扫目录扫描端点 /api/v1/dir-scans（解耦归档，对任意文件夹浅/深扫描）
	dirScanSvc := dirscan.NewService(dirscan.Deps{
		Jobs:              jobsRepo,
		Dirs:              scavengeDirsRepo,
		Projects:          projectsRepo, // 扫描对齐(align)反查活动项目 + 读构成快照
		Scanner:           dirscan.NewScanner(dirscan.DefaultConfig()),
		Audit:             auditLogger,
		HeartbeatInterval: cfg.JobLiveness().HeartbeatInterval,
		Logger:            logger,
	})
	dirScanHandler := dirscanapi.NewHandler(&dirscanapi.Deps{
		Service: dirScanSvc,
		Jobs:    jobsRepo,
		Dirs:    scavengeDirsRepo,
	})
	router.Mount(config.APIVersionBase+"/dir-scans", dirScanHandler.Routes())
	logger.Info("scavenge dir-scan api mounted", "path", config.APIVersionBase+"/dir-scans")

	// 幂等重启：boot 时把上次进程残留的停滞 composition 任务收尾（running → paused），
	// 用户重新触发即新建一行从头扫（不做断点续传）
	if _, sweepErr := jobsRepo.SweepStalled(context.Background(), domain.JobLaneComposition, cfg.JobLiveness().MarkDeadThreshold); sweepErr != nil {
		logger.Warn("boot sweep composition jobs failed", "err", sweepErr)
	}

	// 4.1 Radar lane 独立装配（Indexer + LinkResolver + handler + scan_jobs 生命周期）
	radarSetup := radarapi.Mount(router, config.PrefixProjects, radarapi.SetupDeps{
		Projects: projectsRepo,
		Audit:    auditLogger,
		Locks:    lockSvc,
		Emitter:  hub,
		IndexerCfg: radar.IndexerConfig{
			Roots:       rootsProvider,
			ActiveRoots: cfg.ActiveRoots, // 保留兜底；Roots 已是首选
			Excluded: func(ctx context.Context) (map[string]struct{}, error) {
				return excludedNamesRepo.ListEnabledLower(ctx)
			},
			Budgets: budgetsProvider,
			Interval:           time.Duration(cfg.IndexerIntervalSec) * time.Second,
			ScanBudget:         time.Duration(cfg.IndexerScanBudgetSec) * time.Second,
			MissingGraceScans:  cfg.IndexerMissingGraceScans,
			MissingGraceWindow: time.Duration(cfg.IndexerMissingGraceHours) * time.Hour,
		},
		ScanJobs:    scanJobsSvc,
		Composition: compositionSvc,
		DirStats:    dirStatsRepo,
		SizeHistory: sizeHistoryRepo,
		// 活动项目删除（回收站）：回收站目录名与整理面板软删对齐
		Jobs:         jobsRepo,
		TrashDirName: cfg.ScavengeQuarantineDir,
	})

	// 4.1.1 Sweep goroutine：周期巡检各 lane 的停滞 inflight 任务
	// scan → dead；archive → paused（可人工恢复）；composition → paused
	// archive 被判停滞 = 持锁进程已死，同步清理孤儿项目锁（否则锁悬挂到 TTL）
	sweepTargets := []sweepTarget{
		{name: "scan_jobs", sweep: scanJobsSvc.SweepDead},
		{name: "archive_jobs", sweep: func(ctx context.Context) (int64, error) {
			ids, err := jobsRepo.SweepStalled(ctx, domain.JobLaneArchive, cfg.JobLiveness().MarkDeadThreshold)
			for _, id := range ids {
				if relErr := lockSvc.ForceReleaseByJob(ctx, id); relErr != nil {
					logger.Warn("release orphan archive lock failed", "job_id", id, "err", relErr)
				}
			}
			return int64(len(ids)), err
		}},
		{name: "composition_jobs", sweep: func(ctx context.Context) (int64, error) {
			// composition 无项目级 DB 锁（单例靠 jobs 部分唯一索引），停滞 → paused 即可
			ids, err := jobsRepo.SweepStalled(ctx, domain.JobLaneComposition, cfg.JobLiveness().MarkDeadThreshold)
			return int64(len(ids)), err
		}},
	}
	go runSweepLoop(context.Background(), cfg.JobLiveness(), sweepTargets, logger)

	// 4.1.2 /api/v1/config/liveness：前端启动期拉一次，避免阈值前后端各自硬编码
	mountLivenessConfig(router, cfg)

	// 4.1.5 Archive lane 独立装配（Orchestrator + handler）
	var archiveOrch *archive.Orchestrator
	archiveCfg, err := archive.LoadConfig()
	if err != nil {
		logger.Warn("archive config disabled (env missing)", "err", err)
	} else {
		archiveOrch = archiveapi.Mount(router, &archiveapi.MountDeps{
			JobsRepo: jobsRepo,
			ProjRepo: projectsRepo,
			LockSvc:  lockSvc,
			Auditor:  auditLogger,
			Emitter:  hub,
			Config:   archiveCfg,
			Liveness: cfg.JobLiveness(),
			Prefix:   config.PrefixArchive,
		})
		archiveapi.StartResume(context.Background(), archiveOrch)
	}

	// 4.1.6 统一任务端点 /api/v1/jobs（跨 lane 列表 / 详情 / latest / current / cancel / pause / resume / 软删）
	// 装配位置在各 lane 服务之后：pause 需按 lane 分派 StopRun（进程内取消执行）。
	// Composition / Archive 可为 nil（对应能力未配置）→ 该 lane 暂停仅 DB 标记
	jobsDeps := &jobsapi.Deps{Jobs: jobsRepo, Composition: compositionSvc, Scavenge: dirScanSvc}
	if archiveOrch != nil {
		jobsDeps.Archive = archiveOrch
	}
	jobsHandler := jobsapi.NewHandler(jobsDeps)
	router.Mount(config.APIVersionBase+"/jobs", jobsHandler.Routes())
	logger.Info("unified jobs api mounted", "path", config.APIVersionBase+"/jobs")

	// 4.1.7 TrueNAS 项目盘监控（PROJECT_TRUENAS_* env 缺失时整块跳过）
	truenasCtx, truenasCancel := context.WithCancel(context.Background())
	defer truenasCancel()
	if cfg.TrueNASEnabled() {
		startTrueNASCollector(truenasCtx, cfg, hub, router, logger)
	} else {
		logger.Info("truenas monitoring disabled (PROJECT_TRUENAS_WS_URL or PROJECT_TRUENAS_KEY missing)")
	}

	// 4.2 Indexer 改纯手动触发（ADR-0016）：不再启动自动周期 RunLoop。
	// 扫描全部经 POST /projects/scan → Indexer.RunOnce(manual)，单例锁防多人并发。
	// radarSetup.Indexer 仍存活供 handler 手动调用；此处不再起后台 goroutine。
	_ = radarSetup // Indexer 由 handler 持有触发，main 不再驱动周期循环

	handler := http.Handler(router)
	srv := &http.Server{
		Addr:              cfg.Addr(),
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}

	// 信号监听：SIGINT / SIGTERM 触发优雅停机
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	serverErr := make(chan error, 1)
	go func() {
		logger.Info("salvage_service starting", "addr", cfg.Addr(), "active_roots", cfg.ActiveRoots)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			serverErr <- err
		}
		close(serverErr)
	}()

	select {
	case err := <-serverErr:
		if err != nil {
			logger.Error("server crashed", "err", err)
			os.Exit(1)
		}
	case <-ctx.Done():
		logger.Info("shutdown signal received, stopping...")
	}

	// 优雅停机顺序：HTTP server → Hub（关闭所有订阅者）→ pool（defer 兜底）
	// Indexer 已改纯手动，无后台周期循环需取消（ADR-0016）
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown failed", "err", err)
		os.Exit(1)
	}
	truenasCancel()
	hub.Close()
	logger.Info("salvage_service stopped cleanly")
}

// startTrueNASCollector 启动 TrueNAS 项目盘监控守护：
// 连接 WS → 跑 Collector → 每次 metrics 更新推 events.Hub（lane=system, type=host_metrics）。
// 任何阶段失败：日志告警，不阻塞主服务（雷达页降级到无数据状态即可）。
// 同时注册 REST GET /api/v1/host-metrics/latest，前端 mount 时秒得首屏数据（不等 SSE 下一帧）。
func startTrueNASCollector(ctx context.Context, cfg *config.Config, hub *events.Hub, router chi.Router, logger *slog.Logger) {
	client := truenas.NewClient(truenas.ClientOptions{
		URL:       cfg.TrueNASWSURL,
		APIKey:    cfg.TrueNASAPIKey,
		VerifyTLS: cfg.TrueNASVerifyTLS,
		Logger:    logger,
	})

	// 连接放主线程同步进行，失败不致命（雷达页降级显示 disconnected）
	connectCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	if err := client.Connect(connectCtx); err != nil {
		logger.Warn("truenas connect failed, monitoring disabled this run", "err", err)
		return
	}

	host := hostFromURL(cfg.TrueNASWSURL)
	collector := truenas.NewCollector(client, truenas.CollectorConfig{
		Host:          host,
		PoolPollSec:   cfg.TrueNASPollSec,
		SystemPollSec: 300,
	}, logger)

	// EmitFunc：把 HostMetrics 包成 events.Event 推 Hub
	collector.SetEmitter(func(m truenas.HostMetrics) {
		hub.Emit(events.Event{
			Type:      "host_metrics",
			Lane:      events.LaneSystem,
			Payload:   metricsToPayload(m),
			EmittedAt: m.Timestamp,
		})
	})

	// REST endpoint：返回最新 snapshot；首屏预 fetch + SSE 增量更新的标准模式
	router.Get("/api/v1/host-metrics/latest", func(w http.ResponseWriter, _ *http.Request) {
		snapshot, ok := collector.Latest()
		if !ok {
			w.WriteHeader(http.StatusNoContent) // 尚未拿到首帧
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		if err := json.NewEncoder(w).Encode(snapshot); err != nil {
			logger.Warn("host-metrics/latest encode failed", "err", err)
		}
	})

	// Daemon 跑在后台；ctx 取消时优雅退出
	go func() {
		defer func() { _ = client.Close() }()
		if err := collector.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
			logger.Warn("truenas collector exited", "err", err)
		}
	}()

	logger.Info("truenas monitoring enabled", "host", host, "pool_poll_sec", cfg.TrueNASPollSec)
}

// hostFromURL 从 ws://host[:port]/path 提取 host 段；解析失败返回原 URL。
func hostFromURL(rawURL string) string {
	u, err := url.Parse(rawURL)
	if err != nil || u.Host == "" {
		return rawURL
	}
	return u.Host
}

// metricsToPayload 把强类型 HostMetrics 转成 events.Event.Payload 需要的 map。
// 通过先 marshal 后 unmarshal 复用 json tag（避免手写 26 个字段映射）。
func metricsToPayload(m truenas.HostMetrics) map[string]any {
	data, err := json.Marshal(m)
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	var payload map[string]any
	if err := json.Unmarshal(data, &payload); err != nil {
		return map[string]any{"error": err.Error()}
	}
	return payload
}

// sweepTarget 是一条 lane 的停滞巡检入口（机制统一，各 lane 注入自己的策略）。
type sweepTarget struct {
	name  string
	sweep func(ctx context.Context) (int64, error)
}

// runSweepLoop 后台 goroutine：按 SweepInterval 巡检三条 lane 的停滞 inflight 任务。
// 进程退出由 ctx 决定；单 lane DB 失败仅 warn 不影响其余 lane
func runSweepLoop(ctx context.Context, liveness config.JobLivenessConfig, targets []sweepTarget, logger *slog.Logger) {
	names := make([]string, 0, len(targets))
	for _, t := range targets {
		names = append(names, t.name)
	}
	logger.Info("sweep loop started",
		"targets", names,
		"sweep_interval", liveness.SweepInterval,
		"mark_dead_threshold", liveness.MarkDeadThreshold,
	)
	ticker := time.NewTicker(liveness.SweepInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			for _, t := range targets {
				n, err := t.sweep(ctx)
				if err != nil {
					logger.Warn("sweep failed", "target", t.name, "err", err)
					continue
				}
				if n > 0 {
					logger.Warn("sweep marked stalled jobs", "target", t.name, "count", n)
				}
			}
		}
	}
}

// mountLivenessConfig 暴露派生判活阈值给前端；启动期拉一次即可
// 用 inline closure 替代独立 handler 包：单端点不值得新建一层
func mountLivenessConfig(r chi.Router, cfg *config.Config) {
	liveness := cfg.JobLiveness()
	r.Get(config.APIVersionBase+"/config/liveness", func(w http.ResponseWriter, _ *http.Request) {
		body := map[string]any{
			"heartbeat_sec":           int(liveness.HeartbeatInterval.Seconds()),
			"suspect_threshold_sec":   int(liveness.SuspectThreshold.Seconds()),
			"mark_dead_threshold_sec": int(liveness.MarkDeadThreshold.Seconds()),
			"sweep_interval_sec":      int(liveness.SweepInterval.Seconds()),
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(body)
	})
}
