// Package radar — Indexer
//
// 职责: 周期性扫描 active_roots 一级子目录，刷新 salvage_projects 表（Upsert + scan snapshot + live_status 推导）。
// 场景: main.go 启动后 RunLoop；handler 手动触发 RunOnce。
// 可替换性: Walk 实现完全可替换；ProgressEmitter / ProjectsRepo 注入。
package radar

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/audit"
	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/filelock"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
	"github.com/amazing-ike/forge_web/salvage_service/internal/scanjob"
)

// 默认参数（与架构文档 §6.2 对齐）
const (
	defaultInterval             = 900 * time.Second
	defaultScanBudget           = 300 * time.Second
	defaultPerProjectBudget     = 120 * time.Second
	defaultMTimeInUseWindow     = 10 * time.Minute
	defaultMTimeActiveWindow    = 7 * 24 * time.Hour
	defaultMTimeObservingWindow = 14 * 24 * time.Hour
	defaultMissingGraceScans    = 3
	defaultMissingGraceWindow   = 72 * time.Hour
	markerFileName              = ".forge_project_code"

	// stopReasonPerProjectBudget 写入 size_stop_reason：单项目测量预算超时
	// （与 composition 的 budget_exceeded / max_rpc / depth_truncated 同一字段消费）
	stopReasonPerProjectBudget = "per_project_budget"
)

// 扫描跳过目录黑名单（前缀匹配，命中即 SkipDir）
var skipDirNames = []string{".git", "node_modules", ".salvage_trash", ".cache", "__pycache__"}

// ActiveRootsProvider 返回当前应扫描的根目录列表（动态）
//
// 设计要点：每次 RunOnce 都 call 一次，让 Settings UI 改的 active_roots 立刻生效
// 不需要重启服务；env 模式封一个静态 closure 即可兼容
type ActiveRootsProvider func(ctx context.Context) ([]string, error)

// StaticActiveRoots 把静态字符串切片包成 Provider（用于 env 兜底 / 测试）
func StaticActiveRoots(roots []string) ActiveRootsProvider {
	return func(_ context.Context) ([]string, error) {
		return roots, nil
	}
}

// ExcludedNamesProvider 返回「非项目名称黑名单」的小写名集合（动态）。
//
// 设计要点：每轮 RunOnce 拉一次，让设置 UI 改的黑名单立刻生效，无需重启。
// 命中的目录名 indexer 直接跳过（不 Upsert）；返回 nil/空集表示不过滤。
type ExcludedNamesProvider func(ctx context.Context) (map[string]struct{}, error)

// IndexerConfig 是 Indexer 的运行时配置。
type IndexerConfig struct {
	Roots                ActiveRootsProvider   // ⭐ 动态根目录源（DB 优先 / env fallback）
	Excluded             ExcludedNamesProvider // 非项目名称黑名单（动态；nil = 不过滤）
	Budgets              ScanBudgetsProvider   // 扫描预算（settings 动态；nil = 用 PerProjectBudget 静态值）
	ActiveRoots          []string              // ⚠️ Deprecated: 兜底字段；优先用 Roots
	Interval             time.Duration         // 两轮扫描间隔
	ScanBudget           time.Duration         // 单轮扫描超时预算
	PerProjectBudget     time.Duration         // 单项目体积测量预算（防大项目腰斩整轮）
	MTimeInUseWindow     time.Duration         // <此窗口 → in_use
	MTimeActiveWindow    time.Duration         // <此窗口 → active
	MTimeObservingWindow time.Duration         // <此窗口 → observing；其余 idle
	MissingGraceScans    int                   // 连续扫不到达此次数 → 软删
	MissingGraceWindow   time.Duration         // 或缺席超此时长 → 软删（两条件 OR）
}

// withDefaults 把零值字段填默认值。
// Roots 为 nil 时用 ActiveRoots 兜底封一个静态 provider，保证旧装配链路兼容
func (c IndexerConfig) withDefaults() IndexerConfig {
	out := c
	if out.Roots == nil {
		out.Roots = StaticActiveRoots(out.ActiveRoots)
	}
	if out.Excluded == nil {
		out.Excluded = func(_ context.Context) (map[string]struct{}, error) { return nil, nil }
	}
	if out.Interval <= 0 {
		out.Interval = defaultInterval
	}
	if out.ScanBudget <= 0 {
		out.ScanBudget = defaultScanBudget
	}
	if out.PerProjectBudget <= 0 {
		out.PerProjectBudget = defaultPerProjectBudget
	}
	if out.MTimeInUseWindow <= 0 {
		out.MTimeInUseWindow = defaultMTimeInUseWindow
	}
	if out.MTimeActiveWindow <= 0 {
		out.MTimeActiveWindow = defaultMTimeActiveWindow
	}
	if out.MTimeObservingWindow <= 0 {
		out.MTimeObservingWindow = defaultMTimeObservingWindow
	}
	if out.MissingGraceScans <= 0 {
		out.MissingGraceScans = defaultMissingGraceScans
	}
	if out.MissingGraceWindow <= 0 {
		out.MissingGraceWindow = defaultMissingGraceWindow
	}
	return out
}

// Stats 是单轮扫描结果统计。
type Stats struct {
	RootsScanned   int       `json:"roots_scanned"`
	ProjectsSeen   int       `json:"projects_seen"`
	ProjectsNew    int       `json:"projects_new"`
	ProjectsUpdate int       `json:"projects_update"`
	Errors         int       `json:"errors"`
	Partial        bool      `json:"partial"`
	StartedAt      time.Time `json:"started_at"`
	FinishedAt     time.Time `json:"finished_at"`
}

// projectMeasure 是单项目的扫描中间结果。
type projectMeasure struct {
	sizeBytes   int64
	fileCount   int32
	dirCount    int32
	latestMtime time.Time
	hasMarker   bool
}

// Indexer 是雷达索引器。
type Indexer struct {
	repo    *repository.ProjectsRepo
	audit   *audit.Logger
	emitter ProgressEmitter
	cfg     IndexerConfig
	jobs    *scanjob.Service // 可选；nil 时退化为旧 SSE-only 路径（兼容老测试）
}

// NewIndexer 构造 Indexer；emitter 为 nil 时使用 SlogEmitter。
// jobs 为 nil 时表示不接入 scan_jobs DB 生命周期（兼容路径）
func NewIndexer(repo *repository.ProjectsRepo, auditLogger *audit.Logger, emitter ProgressEmitter, cfg IndexerConfig, jobs *scanjob.Service) *Indexer {
	out := emitter
	if out == nil {
		out = NewSlogEmitter()
	}
	return &Indexer{
		repo:    repo,
		audit:   auditLogger,
		emitter: out,
		cfg:     cfg.withDefaults(),
		jobs:    jobs,
	}
}

// RunOnce 执行一轮扫描；ScanBudget 超时则提前停止并标记 Partial。
//
// 接入 scanjob 后流程：
//  1. CreateRunning：插入 scan_jobs 一行（UNIQUE 部分索引 → 已 running 直接 409 / 跳过）
//  2. StartHeartbeat：独立 goroutine touch updated_at（判活与进度更新解耦）
//  3. Phase 1：列所有 active_root 一级子目录算 plannedTotal → 写 units_total
//  4. Phase 2：逐项目 walk + Upsert，节流写 progress
//  5. Finalize：终态 done / partial / failed
//
// trigger / user 透传给 scan_jobs 记录来源；jobs 为 nil 时退化为旧 SSE-only 路径
func (i *Indexer) RunOnce(ctx context.Context, trigger domain.ScanJobTrigger, user *string) (Stats, error) {
	stats := Stats{StartedAt: time.Now().UTC()}
	defer func() {
		stats.FinishedAt = time.Now().UTC()
	}()

	// 动态拉根目录（DB 优先；env fallback）；空切片视为 idle 跳过
	activeRoots, err := i.cfg.Roots(ctx)
	if err != nil {
		return stats, fmt.Errorf("load active_roots: %w", err)
	}
	if len(activeRoots) == 0 {
		return stats, errors.New("active_roots is empty (no enabled rows in salvage_active_roots)")
	}

	// 拉一次「非项目名称黑名单」（小写集合）；失败不致命，退化为不过滤
	excluded, exErr := i.cfg.Excluded(ctx)
	if exErr != nil {
		slog.Warn("load excluded names failed, scanning without filter", "err", exErr)
		excluded = nil
	}

	scanCtx, cancel := context.WithTimeout(ctx, i.cfg.ScanBudget)
	defer cancel()

	// 0. 抢占 NAS 文件锁（运维可见层 + 强制释放钩子）；DB UNIQUE 是兜底
	// 锁的释放在函数返回前（defer），即使 panic 也释放
	var lockHolder *filelock.Metadata
	if i.jobs != nil {
		actorLabel := "system:indexer"
		if user != nil && *user != "" {
			actorLabel = *user
		}
		meta, lockErr := i.jobs.AcquireScanLock(scanjob.AcquireScanLockOptions{
			Trigger: trigger,
			Actor:   actorLabel,
			Payload: map[string]any{
				"active_roots": activeRoots,
				"budget_sec":   int(i.cfg.ScanBudget.Seconds()),
			},
		})
		if lockErr != nil {
			return stats, fmt.Errorf("acquire scan file-lock: %w", lockErr)
		}
		lockHolder = meta
		defer func() {
			if relErr := i.jobs.ReleaseScanLock(); relErr != nil {
				slog.Warn("release scan file-lock failed", "err", relErr)
			}
		}()
	}
	_ = lockHolder // 仅用于日志/调试

	// 1. 创建 scan_jobs 行（DB 单例锁）；jobs 为 nil 时退化使用纯内存 jobID
	var dbJob *domain.ScanJob
	jobID := newJobID()
	var throttler *scanjob.Throttler
	if i.jobs != nil {
		payload, _ := json.Marshal(map[string]any{
			"active_roots": activeRoots,
			"budget_sec":   int(i.cfg.ScanBudget.Seconds()),
		})
		created, err := i.jobs.CreateRunning(ctx, trigger, user, payload)
		if err != nil {
			return stats, fmt.Errorf("create scan_job: %w", err)
		}
		dbJob = created
		jobID = dbJob.ID.String()

		// 2. 启心跳 goroutine（与扫描业务完全独立）
		stopHeartbeat := scanjob.StartHeartbeat(scanCtx, i.jobs.Repo(), dbJob.ID, i.jobs.HeartbeatInterval())
		defer stopHeartbeat()

		throttler = i.jobs.NewThrottler(dbJob.ID)
	}

	i.emitter.Emit(newEvent(EventScanStarted, jobID, map[string]any{
		"active_roots": activeRoots,
		"budget_sec":   int(i.cfg.ScanBudget.Seconds()),
	}))

	// 3. Phase 1：先扫一遍所有 active_root 的一级子目录算总数（cheap），UPDATE units_total
	planned := i.countPlannedProjects(scanCtx, activeRoots, excluded)
	if throttler != nil {
		total := int64(planned)
		msg := fmt.Sprintf("Phase 1 · 已发现 %d 个项目", planned)
		throttler.Flush(scanCtx, domain.ScanJobProgress{
			UnitsDone:       0,
			UnitsTotal:      &total,
			ProgressPercent: 0,
			ProgressMessage: &msg,
		})
	}

	// 4. Phase 2：逐项目 walk → measure → upsert → 节流写进度
	// 同时收集"本轮成功 ReadDir 的根"，作为 Phase 3 孤儿检测的唯一作用域
	// 单项目预算每轮从 settings 拉一次（provider 缺席时用静态配置兜底），改设置立即生效
	perProjectBudget := i.cfg.PerProjectBudget
	if i.cfg.Budgets != nil {
		perProjectBudget = time.Duration(i.cfg.Budgets(scanCtx).WithDefaults().IndexerPerProjectBudgetSec) * time.Second
	}
	scannedRoots := make([]string, 0, len(activeRoots))
	for _, root := range activeRoots {
		if scanCtx.Err() != nil {
			stats.Partial = true
			break
		}
		if i.scanRoot(scanCtx, jobID, root, &stats, throttler, planned, excluded, perProjectBudget) {
			scannedRoots = append(scannedRoots, root)
		}
	}

	// 4.5 Phase 3：孤儿检测（文件夹消失 → 软删）。
	// 🔴 仅在「完整轮」执行：partial / 超时一律跳过——否则大量没扫到的项目会被误标 missing。
	// 作用域限定 scannedRoots：本轮 ReadDir 失败（NAS 掉线）的根不在内，其下项目不受影响。
	if !stats.Partial && scanCtx.Err() == nil {
		i.reconcileMissing(scanCtx, stats.StartedAt, scannedRoots)
	}

	// 5. Finalize：终态写入
	finalState := domain.ScanJobStateDone
	var partialReason *string
	if scanCtx.Err() != nil || stats.Partial {
		stats.Partial = true
		finalState = domain.ScanJobStatePartial
		reason := "budget_exceeded"
		partialReason = &reason
		i.emitter.Emit(newEvent(EventScanPartial, jobID, map[string]any{
			"reason":        "budget_exceeded",
			"projects_seen": stats.ProjectsSeen,
			"projects_new":  stats.ProjectsNew,
		}))
		i.logScanPartial(ctx, jobID, stats)
	}

	i.emitter.Emit(newEvent(EventScanDone, jobID, map[string]any{
		"projects_seen":   stats.ProjectsSeen,
		"projects_new":    stats.ProjectsNew,
		"projects_update": stats.ProjectsUpdate,
		"errors":          stats.Errors,
		"partial":         stats.Partial,
	}))

	if i.jobs != nil && dbJob != nil {
		// finalize 用独立 ctx（不带 ScanBudget 超时），避免恰好超时时写不进终态
		finCtx, finCancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer finCancel()
		if err := i.jobs.Repo().Finalize(finCtx, dbJob.ID, finalState, domain.ScanJobStats{
			ProjectsSeen:   int32(stats.ProjectsSeen),
			ProjectsNew:    int32(stats.ProjectsNew),
			ProjectsUpdate: int32(stats.ProjectsUpdate),
			Errors:         int32(stats.Errors),
		}, nil, partialReason); err != nil {
			slog.Warn("finalize scan_job failed", "job_id", dbJob.ID, "err", err)
		}
	}

	return stats, nil
}

// countPlannedProjects Phase 1：仅 readdir 一级子目录，不进入项目内部
// 失败的根静默跳过（不阻塞主路径），返回总数
func (i *Indexer) countPlannedProjects(ctx context.Context, activeRoots []string, excluded map[string]struct{}) int {
	count := 0
	for _, root := range activeRoots {
		if ctx.Err() != nil {
			break
		}
		entries, err := os.ReadDir(root)
		if err != nil {
			slog.Debug("phase1 read root failed", "root", root, "err", err)
			continue
		}
		for _, entry := range entries {
			if entry.IsDir() && !isSkippedDir(entry.Name()) && !isExcludedName(entry.Name(), excluded) {
				count++
			}
		}
	}
	return count
}

// isExcludedName 判断目录名是否命中黑名单（大小写不敏感）。
func isExcludedName(name string, excluded map[string]struct{}) bool {
	if len(excluded) == 0 {
		return false
	}
	_, hit := excluded[strings.ToLower(name)]
	return hit
}

// RunLoop 周期循环；ctx 取消即退出。
// 每次循环以 auto_loop 触发；如果当前已有 running（手动触发占用），自动退让本轮。
func (i *Indexer) RunLoop(ctx context.Context) error {
	ticker := time.NewTicker(i.cfg.Interval)
	defer ticker.Stop()

	if _, err := i.RunOnce(ctx, domain.ScanJobTriggerAutoLoop, nil); err != nil {
		if errors.Is(err, repository.ErrScanJobAlreadyRunning) {
			slog.Info("indexer first run skipped: another job is running")
		} else {
			slog.Warn("indexer first run failed", "err", err)
		}
	}

	for {
		select {
		case <-ctx.Done():
			slog.Info("indexer loop stopped", "reason", ctx.Err())
			return ctx.Err()
		case <-ticker.C:
			if _, err := i.RunOnce(ctx, domain.ScanJobTriggerAutoLoop, nil); err != nil {
				if errors.Is(err, repository.ErrScanJobAlreadyRunning) {
					slog.Info("indexer run skipped: another job is running")
					continue
				}
				slog.Warn("indexer run failed", "err", err)
			}
		}
	}
}

// scanRoot 扫描单个 active_root 的一级子目录。
// throttler / planned 可为 0/nil（兼容 jobs=nil 路径）；非 nil 时每完成一个项目推一帧进度
// 返回值：是否成功 ReadDir（根可达）。false 表示根不可达，不应纳入孤儿检测作用域。
func (i *Indexer) scanRoot(ctx context.Context, jobID, root string, stats *Stats, throttler *scanjob.Throttler, planned int, excluded map[string]struct{}, perProjectBudget time.Duration) bool {
	stats.RootsScanned++

	entries, err := os.ReadDir(root)
	if err != nil {
		stats.Errors++
		slog.Warn("read active_root failed", "root", root, "err", err)
		return false
	}

	for _, entry := range entries {
		if ctx.Err() != nil {
			// 根可读但中途超时；返回 true（ReadDir 已成功），partial 会让 Phase3 整体跳过
			return true
		}
		if !entry.IsDir() {
			continue
		}
		if isSkippedDir(entry.Name()) {
			continue
		}
		// 命中「非项目名称黑名单」→ 跳过，不 Upsert
		if isExcludedName(entry.Name(), excluded) {
			continue
		}

		projectPath := filepath.Join(root, entry.Name())
		if err := i.indexOneProject(ctx, jobID, root, projectPath, entry.Name(), stats, perProjectBudget); err != nil {
			stats.Errors++
			slog.Warn("index project failed", "path", projectPath, "err", err)
		}

		// 节流写进度（throttler 内部按 时间 + 百分比 双门决定是否落库）
		if throttler != nil {
			percent := computePercent(stats.ProjectsSeen, planned)
			current := entry.Name()
			msg := fmt.Sprintf("已索引 %d / %d 项目 · %d 错误", stats.ProjectsSeen, planned, stats.Errors)
			var totalPtr *int64
			if planned > 0 {
				t := int64(planned)
				totalPtr = &t
			}
			throttler.Update(ctx, domain.ScanJobProgress{
				UnitsDone:       int64(stats.ProjectsSeen),
				UnitsTotal:      totalPtr,
				ProgressPercent: percent,
				ProgressCurrent: &current,
				ProgressMessage: &msg,
			})
		}
	}
	return true
}

// computePercent 把 done/total 钳到 0-99 的 int16；终态由 Finalize 强制拉满 100
func computePercent(done, total int) int16 {
	if total <= 0 {
		return 0
	}
	p := int64(done) * 100 / int64(total)
	if p >= 100 {
		return 99
	}
	if p < 0 {
		return 0
	}
	return int16(p)
}

// indexOneProject 度量单个项目并写库。
func (i *Indexer) indexOneProject(ctx context.Context, jobID, root, projectPath, name string, stats *Stats, perProjectBudget time.Duration) error {
	measure, timedOut, err := i.measureProject(ctx, projectPath, perProjectBudget)
	if err != nil {
		return fmt.Errorf("measure: %w", err)
	}

	liveStatus := i.deriveLiveStatus(measure.latestMtime)
	now := time.Now().UTC()

	entry := &domain.ProjectEntry{
		Path:          projectPath,
		ActiveRoot:    root,
		DisplayName:   name,
		SizeBytes:     measure.sizeBytes,
		FileCount:     measure.fileCount,
		DirCount:      measure.dirCount,
		SizeComplete:  !timedOut,
		HasMarker:     measure.hasMarker,
		LiveStatus:    liveStatus,
		SalvageStage:  domain.SalvageStageUntouched,
		InUseSignals:  json.RawMessage("[]"),
		LastScannedAt: now,
	}
	if !measure.latestMtime.IsZero() {
		mtime := measure.latestMtime
		entry.LatestMtime = &mtime
	}
	if timedOut {
		reason := stopReasonPerProjectBudget
		entry.SizeStopReason = &reason
	}

	// 测量超时 → 走「仅活性」写库：保留旧 size（含 composition 精确值），标 size_complete=false；
	// 否则正常 Upsert（完整测量，size_complete=true）。杜绝把残值覆盖到精确值上。
	var (
		id       uuid.UUID
		inserted bool
	)
	if timedOut {
		id, inserted, err = i.repo.UpsertActivityOnly(ctx, entry)
	} else {
		id, inserted, err = i.repo.Upsert(ctx, entry)
	}
	if err != nil {
		return fmt.Errorf("upsert: %w", err)
	}

	stats.ProjectsSeen++
	if inserted {
		stats.ProjectsNew++
	} else {
		stats.ProjectsUpdate++
	}

	i.emitter.Emit(newEvent(EventProjectIndexed, jobID, map[string]any{
		"salvage_project_id": id.String(),
		"path":               projectPath,
		"display_name":       name,
		"size_bytes":         measure.sizeBytes,
		"file_count":         measure.fileCount,
		"live_status":        string(liveStatus),
		"is_new":             inserted,
	}))

	i.logProjectScanned(ctx, id, inserted, measure, liveStatus)
	return nil
}

// measureProject 递归度量目录大小 / 文件数 / 最大 mtime / marker。
//
// 返回 timedOut：单项目预算或整轮预算超时即 true——此时 m 是「走到一半的部分值」，
// 调用方据此走「只更新活性、不落 size」路径，绝不把残值写库（核心：杜绝 10TB 显示成 600G）。
func (i *Indexer) measureProject(ctx context.Context, projectPath string, perProjectBudget time.Duration) (projectMeasure, bool, error) {
	var m projectMeasure

	// 单项目独立预算：大项目最多花 perProjectBudget 尝试，量不完即超时标记，
	// 不腰斩整轮（整轮 ScanBudget 仍是总闸，取两者先到者）。
	measureCtx := ctx
	if perProjectBudget > 0 {
		var cancel context.CancelFunc
		measureCtx, cancel = context.WithTimeout(ctx, perProjectBudget)
		defer cancel()
	}

	markerPath := filepath.Join(projectPath, markerFileName)
	if st, err := os.Stat(markerPath); err == nil && !st.IsDir() {
		m.hasMarker = true
	}

	// NAS 上存在 mtime 写坏成未来时间的文件（拷贝工具/渲染农场产物），
	// 若参与 latestMtime 竞争会把项目永久判成「使用中」且前端相对时间变负数，故一律剔除
	scanStartedAt := time.Now()

	walkErr := filepath.WalkDir(projectPath, func(path string, d fs.DirEntry, err error) error {
		if measureCtx.Err() != nil {
			return measureCtx.Err()
		}
		if err != nil {
			// 权限 / 临时 IO 错误：跳过该节点，不中断整体
			slog.Debug("walk node error", "path", path, "err", err)
			return nil
		}
		if d.IsDir() {
			if path != projectPath && isSkippedDir(d.Name()) {
				return fs.SkipDir
			}
			if path != projectPath {
				m.dirCount++
			}
			return nil
		}
		info, statErr := d.Info()
		if statErr != nil {
			return nil
		}
		m.fileCount++
		m.sizeBytes += info.Size()
		if mtime := info.ModTime(); mtime.After(m.latestMtime) && !mtime.After(scanStartedAt) {
			m.latestMtime = mtime
		}
		return nil
	})
	if walkErr != nil {
		// 超时（单项目或整轮）→ 部分值 + timedOut，调用方不落 size
		if errors.Is(walkErr, context.DeadlineExceeded) || errors.Is(walkErr, context.Canceled) {
			return m, true, nil
		}
		return m, false, walkErr
	}
	return m, false, nil
}

// deriveLiveStatus 按 mtime 与配置窗口推导项目活性。
func (i *Indexer) deriveLiveStatus(latestMtime time.Time) domain.LiveStatus {
	if latestMtime.IsZero() {
		return domain.LiveStatusIdle
	}
	age := time.Since(latestMtime)
	if age < i.cfg.MTimeInUseWindow {
		return domain.LiveStatusInUse
	}
	if age < i.cfg.MTimeActiveWindow {
		return domain.LiveStatusActive
	}
	if age < i.cfg.MTimeObservingWindow {
		return domain.LiveStatusObserving
	}
	return domain.LiveStatusIdle
}

// logProjectScanned 写一条 radar 通道审计事件。
func (i *Indexer) logProjectScanned(ctx context.Context, projectID uuid.UUID, isNew bool, m projectMeasure, status domain.LiveStatus) {
	lane := domain.AuditLaneRadar
	payload := map[string]any{
		"is_new":      isNew,
		"size_bytes":  m.sizeBytes,
		"file_count":  m.fileCount,
		"dir_count":   m.dirCount,
		"has_marker":  m.hasMarker,
		"live_status": string(status),
	}
	raw, marshalErr := json.Marshal(payload)
	if marshalErr != nil {
		slog.Warn("marshal scan audit payload failed", "err", marshalErr)
		return
	}
	event := &domain.AuditEvent{
		Lane:             &lane,
		EventType:        "project_scanned",
		SalvageProjectID: &projectID,
		Payload:          raw,
	}
	i.appendAuditSafe(ctx, event)
}

// reconcileMissing 在「完整轮」结束后推进缺席项目的存在性状态（软删生命周期）。
// 调用方（RunOnce）已保证：非 partial、未超时、scannedRoots 仅含可达根。
// 绝不删行；仅对本轮新升级为 soft_deleted 的项目落审计（关键不可逆事件）。
func (i *Indexer) reconcileMissing(ctx context.Context, scanStartedAt time.Time, scannedRoots []string) {
	softDeleted, err := i.repo.MarkMissing(ctx, scanStartedAt, scannedRoots, i.cfg.MissingGraceScans, i.cfg.MissingGraceWindow)
	if err != nil {
		slog.Warn("reconcile missing projects failed", "err", err)
		return
	}
	if len(softDeleted) == 0 {
		return
	}
	slog.Info("salvage projects soft-deleted (source missing)", "count", len(softDeleted))
	for _, id := range softDeleted {
		i.logProjectSoftDeleted(ctx, id)
	}
}

// logProjectSoftDeleted 写一条 project_soft_deleted 审计事件（项目源已消失，软删隐藏）。
func (i *Indexer) logProjectSoftDeleted(ctx context.Context, projectID uuid.UUID) {
	lane := domain.AuditLaneRadar
	payload := map[string]any{
		"reason":             "source_missing",
		"grace_scans":        i.cfg.MissingGraceScans,
		"grace_window_hours": int(i.cfg.MissingGraceWindow.Hours()),
	}
	raw, marshalErr := json.Marshal(payload)
	if marshalErr != nil {
		slog.Warn("marshal soft_deleted audit payload failed", "err", marshalErr)
		return
	}
	event := &domain.AuditEvent{
		Lane:             &lane,
		EventType:        "project_soft_deleted",
		SalvageProjectID: &projectID,
		Payload:          raw,
	}
	i.appendAuditSafe(ctx, event)
}

// logScanPartial 写一条 scan_partial 审计事件。
func (i *Indexer) logScanPartial(ctx context.Context, jobID string, stats Stats) {
	lane := domain.AuditLaneRadar
	payload := map[string]any{
		"job_id":          jobID,
		"projects_seen":   stats.ProjectsSeen,
		"projects_new":    stats.ProjectsNew,
		"projects_update": stats.ProjectsUpdate,
		"errors":          stats.Errors,
	}
	raw, marshalErr := json.Marshal(payload)
	if marshalErr != nil {
		slog.Warn("marshal scan_partial payload failed", "err", marshalErr)
		return
	}
	event := &domain.AuditEvent{
		Lane:      &lane,
		EventType: "scan_partial",
		Payload:   raw,
	}
	i.appendAuditSafe(ctx, event)
}

// appendAuditSafe 调用底层 repo Append；audit.Logger 当前没暴露通用 Append，绕道访问 repo。
// 仅在 indexer 内部使用，避免 audit 失败阻塞业务。
func (i *Indexer) appendAuditSafe(ctx context.Context, e *domain.AuditEvent) {
	if i.audit == nil {
		return
	}
	i.audit.AppendGeneric(ctx, e)
}

// isSkippedDir 判断目录名是否在跳过黑名单内。
func isSkippedDir(name string) bool {
	for _, s := range skipDirNames {
		if name == s {
			return true
		}
	}
	// 隐藏目录（.xxx）一律跳过；但保留 marker 检测在 measureProject 起点已完成
	if strings.HasPrefix(name, ".") {
		return true
	}
	return false
}

// newJobID 生成一个雷达 job id（uuid 字符串）。
func newJobID() string {
	return uuid.NewString()
}
