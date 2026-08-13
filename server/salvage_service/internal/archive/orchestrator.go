// Package archive — Orchestrator
//
// 职责: 驱动归档生命周期 queued → locked → scanning → migrating → verifying → done
//       （source_delete 走独立 API）；统一表 salvage_jobs(lane=archive) 之上做 state×phase 降维流转。
// 场景: HTTP handler Create job 后 Submit；启动期 ResumePending 修复挂起任务。
// 可替换性: 内部仅依赖 JobsRepo / Lock / Audit / Emitter 接口型抽象；可替换为 workflow engine。
package archive

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"
	"strings"
	"sync"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/audit"
	"github.com/amazing-ike/forge_web/salvage_service/internal/config"
	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/lock"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
	"github.com/amazing-ike/forge_web/salvage_service/internal/scanjob"
)

// ownerOrchestrator 是默认 lock owner（archive lane 唯一所有者）。
const ownerOrchestrator = "salvage:archive:orchestrator"

// shortJobIDLen 是 target_path 命名中 jobID 截断长度（防过长）。
const shortJobIDLen = 8

// 进度契约的阶段份额：migrate 占 0→80、verify 占 80→100（单位 bytes）
const (
	progressShareMigrate = int64(80)
	progressShareVerify  = int64(20)
)

// 进度 message 文案（统一在此定义，禁止散落到各阶段）
const (
	progressMessageScanning       = "扫描源目录"
	progressMessageMigrating      = "迁移中"
	progressMessageVerifying      = "校验中"
	progressMessageArchived       = "归档完成"
	progressMessageSourceDeleting = "清源中（删除期间暂无细粒度进度）"
)

// ErrJobNotCancellable 表示 job 当前状态不允许取消。
var ErrJobNotCancellable = errors.New("archive: job not in cancellable state")

// ErrJobNotArchived 表示 job 未到 done 终态，禁止清源。
var ErrJobNotArchived = errors.New("archive: job is not archived yet")

// ErrConfirmNameMismatch 表示清源时的 confirm_name 不匹配项目 display_name。
var ErrConfirmNameMismatch = errors.New("archive: confirm name mismatch")

// ErrManifestMissing 表示 manifest 缺失或不可读，禁止清源（清源后唯一可回溯凭证）。
var ErrManifestMissing = errors.New("archive: manifest missing or unreadable")

// ErrNoTargetRoot 表示既没传 target_root 也没配默认归档根，无法确定迁移目的地。
var ErrNoTargetRoot = errors.New("archive: no target root (pass target_root or set SALVAGE_ARCHIVE_TARGET_ROOT)")

// ErrManuallyLocked 表示项目被用户手动锁定，禁止归档 / 清源等修改动作。
var ErrManuallyLocked = errors.New("archive: project is manually locked")

// EnsureNotManuallyLocked 在归档 / 清源等修改动作前置校验：项目被手动锁定则拒绝。
// 手动锁与 archive 工作流锁正交，故需显式校验（UNIQUE(project,lane) 不会自动阻断）。
func (o *Orchestrator) EnsureNotManuallyLocked(ctx context.Context, projectID uuid.UUID) error {
	locked, err := o.lockSvc.IsManuallyLocked(ctx, projectID)
	if err != nil {
		return fmt.Errorf("check manual lock: %w", err)
	}
	if locked {
		return ErrManuallyLocked
	}
	return nil
}

// Orchestrator 驱动 Archive lane 生命周期（基于统一表 salvage_jobs 的 state×phase）。
type Orchestrator struct {
	jobsRepo *repository.JobsRepo
	projRepo *repository.ProjectsRepo
	lockSvc  *lock.Service
	auditor  *audit.Logger
	emitter  ProgressEmitter
	cfg      *Config
	liveness config.JobLivenessConfig

	migrator *Migrator
	verifier *Verifier
	cleaner  *Cleaner

	// 内存中的运行 job 句柄（用于 Cancel）
	mu      sync.Mutex
	cancels map[uuid.UUID]context.CancelFunc

	// 并发闸门
	jobSemaphore chan struct{}
}

// NewOrchestrator 注入依赖构造编排器；emitter 为 nil 时使用 SlogEmitter。
func NewOrchestrator(
	jobsRepo *repository.JobsRepo,
	projRepo *repository.ProjectsRepo,
	lockSvc *lock.Service,
	auditor *audit.Logger,
	emitter ProgressEmitter,
	cfg *Config,
	liveness config.JobLivenessConfig,
) *Orchestrator {
	if emitter == nil {
		emitter = NewSlogEmitter()
	}
	return &Orchestrator{
		jobsRepo:     jobsRepo,
		projRepo:     projRepo,
		lockSvc:      lockSvc,
		auditor:      auditor,
		emitter:      emitter,
		cfg:          cfg,
		liveness:     liveness,
		migrator:     NewMigrator(cfg.PerJobConcurrency, cfg.HashAlgorithm, emitter),
		verifier:     NewVerifier(cfg.HashAlgorithm, emitter),
		cleaner:      NewCleaner(emitter),
		cancels:      make(map[uuid.UUID]context.CancelFunc),
		jobSemaphore: make(chan struct{}, cfg.MaxConcurrentJobs),
	}
}

// SubmitOptions 控制 Submit 行为；TargetRoot 非空时覆盖默认归档根（前端选盘）。
type SubmitOptions struct {
	TargetRoot string
}

// jobRun 是 runJob/Submit 内部传递的运行态快照：从 SalvageJob + payload.archive 抽出热路径字段，
// 避免每步都重解 JSON。projectID 已校验非空（CHECK 约束保证 archive lane 行 salvage_project_id NOT NULL）。
type jobRun struct {
	id         uuid.UUID
	projectID  uuid.UUID
	sourcePath string
	targetPath string
	createdBy  *string
}

// Submit 异步启动 job（非阻塞，立即返回）。job 为统一表行；target_path 缺失时按归档根算出并落库。
func (o *Orchestrator) Submit(ctx context.Context, job *domain.SalvageJob, opts SubmitOptions) error {
	if job == nil {
		return errors.New("job is nil")
	}
	if job.SalvageProjectID == nil {
		return errors.New("archive job missing salvage_project_id")
	}
	ap, err := decodeArchivePayload(job)
	if err != nil {
		return fmt.Errorf("decode archive payload: %w", err)
	}

	run := &jobRun{
		id:         job.ID,
		projectID:  *job.SalvageProjectID,
		sourcePath: ap.SourcePath,
		createdBy:  job.CreatedBy,
	}
	if ap.TargetPath != nil {
		run.targetPath = *ap.TargetPath
	}

	// 计算 target_path（若未指定）并落库；前端选盘与默认归档根都缺失时 fail-fast
	if run.targetPath == "" {
		root := strings.TrimSpace(opts.TargetRoot)
		if root == "" {
			root = strings.TrimSpace(o.cfg.TargetRoot)
		}
		if root == "" {
			return ErrNoTargetRoot
		}
		tp := o.resolveTargetPath(run.id, run.sourcePath, root)
		run.targetPath = tp
		patch, perr := targetPathPatch(tp)
		if perr != nil {
			return perr
		}
		if err := o.jobsRepo.MergePayload(ctx, run.id, patch); err != nil {
			return fmt.Errorf("persist target_path: %w", err)
		}
	}

	// 起一个独立 lifetime 的 context（不绑 HTTP 请求生命周期）
	runCtx, cancel := context.WithCancel(context.Background())
	o.registerCancel(run.id, cancel)

	o.emitter.Emit(newEvent(EventJobAccepted, run.id.String(), map[string]any{
		"salvage_project_id": run.projectID.String(),
		"source_path":        run.sourcePath,
		"target_path":        run.targetPath,
	}))

	go func() {
		defer o.unregisterCancel(run.id)
		defer cancel()

		// 并发闸门
		select {
		case o.jobSemaphore <- struct{}{}:
		case <-runCtx.Done():
			// 排队期间被取消：落 cancelled，避免 DB 永远停在 queued；
			// 已被 pause 落 paused 的行不覆盖（保留可恢复语义）
			if _, err := o.transitionIf(context.Background(), run.id,
				[]domain.JobBaseState{domain.BaseStateQueued}, domain.BaseStateCancelled, nil, nil); err != nil {
				slog.Warn("mark cancelled while queued failed", "job_id", run.id, "err", err)
			}
			return
		}
		defer func() { <-o.jobSemaphore }()

		o.runJob(runCtx, run)
	}()
	return nil
}

// Cancel 设置取消信号；落 cancelled 状态由 runJob 兜底（或 paused 由 ResumePending 兜底）。
func (o *Orchestrator) Cancel(ctx context.Context, jobID uuid.UUID) error {
	o.mu.Lock()
	cancel, ok := o.cancels[jobID]
	o.mu.Unlock()
	if !ok {
		// 当前进程内没有该 job 在跑：直接看 DB 当前状态
		j, err := o.jobsRepo.Get(ctx, jobID)
		if err != nil {
			return err
		}
		if !isInflight(j) {
			return ErrJobNotCancellable
		}
		// 进程间的 job：标记 cancelled（best-effort，未来可通过事件总线广播）
		if err := o.transition(ctx, jobID, domain.BaseStateCancelled, nil, nil); err != nil {
			return err
		}
		// 持锁 goroutine 已不在本进程（崩溃残留 / paused），defer release 永不执行，必须显式清锁
		if err := o.lockSvc.ForceReleaseByJob(ctx, jobID); err != nil {
			slog.Warn("release lock on cross-process cancel failed", "job_id", jobID, "err", err)
		}
		return nil
	}
	cancel()
	o.emitter.Emit(newEvent(EventJobCancelled, jobID.String(), nil))
	return nil
}

// StopRun 仅取消进程内执行上下文，不写任何 DB 状态。
// pause 分派用：行状态由 handler 先行落 paused，这里只负责让 worker 真正停下
// （工序守卫会拦住后续 running 流转，锁由 runJob 的 defer release 释放）。
// 返回是否找到在跑的句柄（false = 该 job 不在本进程执行中）。
func (o *Orchestrator) StopRun(jobID uuid.UUID) bool {
	o.mu.Lock()
	cancel, ok := o.cancels[jobID]
	o.mu.Unlock()
	if !ok {
		return false
	}
	cancel()
	return true
}

// ResumePending 启动时调用：把 DB 中处于 inflight 中间态（running×五工序）的 job 全部标记 paused。
// 原因: 进程崩溃重启后，内存中的 cancel/worker 已丢失，安全做法是暂停等人工触发。
func (o *Orchestrator) ResumePending(ctx context.Context) error {
	lane := domain.JobLaneArchive
	running := domain.BaseStateRunning
	jobs, err := o.jobsRepo.List(ctx, domain.SalvageJobListFilter{Lane: &lane, State: &running})
	if err != nil {
		return fmt.Errorf("list inflight archive jobs: %w", err)
	}
	for _, j := range jobs {
		if !isInflightPhase(j.Phase) {
			continue
		}
		reason := fmt.Sprintf("resumed_at_boot: previous phase was %s", phaseLabel(j.Phase))
		if err := o.transition(ctx, j.ID, domain.BaseStatePaused, j.Phase, &reason); err != nil {
			slog.Warn("resume to paused failed", "job_id", j.ID, "err", err)
			continue
		}
		// 崩溃残留的项目锁必须同步清理：持锁进程已死，defer release 永不执行，
		// 不清理则该项目在 TTL（6h）内无法发起新任务
		if err := o.lockSvc.ForceReleaseByJob(ctx, j.ID); err != nil {
			slog.Warn("release orphan lock failed", "job_id", j.ID, "err", err)
		}
		slog.Info("inflight job paused at boot", "job_id", j.ID, "previous_phase", phaseLabel(j.Phase))
	}
	return nil
}

// DeleteSource 是清源入口（POST /jobs/{id}/delete-source）。
// 校验同步完成（状态 / 确认名 / manifest 可读）后，**新建一条独立 source_delete 行**
// 跑删除（删源最危险，独立审计可溯源，payload 回指母行 archive_job_id）；实际删除异步执行：
// 大目录 os.RemoveAll 可能跑数分钟，不能阻塞 HTTP 请求；前端轮询该 source_delete 行状态到 done。
func (o *Orchestrator) DeleteSource(ctx context.Context, jobID uuid.UUID, confirmName string) error {
	job, err := o.jobsRepo.Get(ctx, jobID)
	if err != nil {
		return err
	}
	// 母行须为 migrate 已完成（state=done）；done 且 kind=migrate 才是 archived 语义
	if job.State != domain.BaseStateDone || job.Kind != domain.JobKindMigrate {
		return ErrJobNotArchived
	}
	if job.SalvageProjectID == nil {
		return errors.New("archive job missing salvage_project_id")
	}
	// 手动锁前置拦截：清源是高危修改动作，锁定项目禁止清源
	if lockErr := o.EnsureNotManuallyLocked(ctx, *job.SalvageProjectID); lockErr != nil {
		return lockErr
	}
	ap, err := decodeArchivePayload(job)
	if err != nil {
		return fmt.Errorf("decode archive payload: %w", err)
	}
	proj, err := o.projRepo.GetByID(ctx, *job.SalvageProjectID)
	if err != nil {
		return fmt.Errorf("get project: %w", err)
	}
	if strings.TrimSpace(confirmName) == "" || confirmName != proj.DisplayName {
		return ErrConfirmNameMismatch
	}
	// 清源前置：manifest 必须存在且可读（删源后唯一可回溯凭证，缺失则拒绝）
	if ap.ManifestPath == nil || strings.TrimSpace(*ap.ManifestPath) == "" {
		return ErrManifestMissing
	}
	if _, err := ReadManifest(*ap.ManifestPath); err != nil {
		return fmt.Errorf("%w: %s", ErrManifestMissing, err.Error())
	}

	// 清源拆独立行：母行（done）保持终态不变，新行承载删源生命周期 + 独立审计
	delPayload, err := newSourceDeletePayload(ap.SourcePath, job.ID.String())
	if err != nil {
		return err
	}
	projectID := *job.SalvageProjectID
	created, err := o.jobsRepo.Insert(ctx, domain.SalvageJobInsert{
		Lane:             domain.JobLaneArchive,
		Kind:             domain.JobKindSourceDelete,
		SalvageProjectID: &projectID,
		TriggeredBy:      domain.ScanJobTriggerManual,
		UnitLabel:        domain.ArchiveJobUnitLabel,
		CreatedBy:        job.CreatedBy,
		Payload:          delPayload,
	})
	if err != nil {
		return fmt.Errorf("create source_delete job: %w", err)
	}
	delID := created.ID
	// 独立行从 queued 直接进 running/source_deleting（删源即工序，无需排队语义）
	if err := o.transition(ctx, delID, domain.BaseStateRunning, phasePtr(domain.PhaseSourceDeleting), nil); err != nil {
		return fmt.Errorf("enter source_deleting: %w", err)
	}
	o.emitter.Emit(newEvent(EventJobAccepted, delID.String(), map[string]any{
		"salvage_project_id": projectID.String(),
		"source_path":        ap.SourcePath,
		"archive_job_id":     job.ID.String(),
	}))

	sourcePath := ap.SourcePath
	// 异步删除：独立 lifetime context（不绑 HTTP 请求）+ 心跳保活（防 sweep 误判停滞）
	go func() {
		runCtx := context.Background()
		stopHeartbeat := scanjob.StartHeartbeat(runCtx, o.jobsRepo, delID, o.liveness.HeartbeatInterval)
		defer stopHeartbeat()

		message := progressMessageSourceDeleting
		if err := o.jobsRepo.UpdateProgress(runCtx, delID, domain.ScanJobProgress{
			ProgressMessage: &message,
		}); err != nil {
			slog.Warn("write source_deleting progress failed", "job_id", delID, "err", err)
		}

		if err := o.cleaner.RemoveSource(runCtx, delID, sourcePath); err != nil {
			errMsg := err.Error()
			if terr := o.transition(runCtx, delID, domain.BaseStateFailed, nil, &errMsg); terr != nil {
				slog.Warn("mark failed after remove source failed", "job_id", delID, "err", terr)
			}
			return
		}

		if err := o.transition(runCtx, delID, domain.BaseStateDone, nil, nil); err != nil {
			slog.Warn("mark source_deleted failed", "job_id", delID, "err", err)
			return
		}
		if err := o.projRepo.UpdateSalvageStage(runCtx, projectID, domain.SalvageStageSourceDeleted); err != nil {
			slog.Warn("update project stage failed", "project_id", projectID, "err", err)
		}
	}()
	return nil
}

// runJob 是状态机主流程。任意一步出错走 failed + 释放锁。
func (o *Orchestrator) runJob(ctx context.Context, run *jobRun) {
	// 1. lock
	release, err := o.lockSvc.AcquireForArchive(ctx, run.projectID, run.id, ownerOrchestrator)
	if err != nil {
		o.failJob(ctx, run.id, fmt.Errorf("acquire lock: %w", err), nil)
		return
	}
	defer func() {
		if rerr := release(context.Background()); rerr != nil {
			slog.Warn("release archive lock failed", "job_id", run.id, "err", rerr)
		}
	}()
	o.emitter.Emit(newEvent(EventLockAcquired, run.id.String(), nil))

	// 条件流转：仅 queued 可进 running；排队期间被暂停/取消的行不得复活
	if moved := o.advance(ctx, run, []domain.JobBaseState{domain.BaseStateQueued}, phasePtr(domain.PhaseLocked), release); !moved {
		return
	}

	// 进度契约接线：心跳保活 + 节流写进度（与 scan lane 共享 scanjob 机制）
	stopHeartbeat := scanjob.StartHeartbeat(ctx, o.jobsRepo, run.id, o.liveness.HeartbeatInterval)
	defer stopHeartbeat()
	throttler := scanjob.NewThrottler(o.jobsRepo, run.id, scanjob.ThrottlerConfig{})

	// 2. scanning → manifest
	if moved := o.advance(ctx, run, []domain.JobBaseState{domain.BaseStateRunning}, phasePtr(domain.PhaseScanning), release); !moved {
		return
	}
	o.emitter.Emit(newEvent(EventScanStarted, run.id.String(), nil))
	scanMessage := progressMessageScanning
	throttler.Update(ctx, domain.ScanJobProgress{ProgressMessage: &scanMessage})
	// 建清单进度：总量未知（percent 保持 0），用消息报活文件数/体量，节流交给 throttler
	onScanProgress := func(filesSeen, bytesSeen int64) {
		message := fmt.Sprintf("%s · 已收录 %d 个文件", progressMessageScanning, filesSeen)
		throttler.Update(ctx, domain.ScanJobProgress{
			UnitsDone:       bytesSeen,
			ProgressMessage: &message,
		})
	}
	manifest, err := ScanSource(run.id, run.sourcePath, run.targetPath, o.cfg.HashAlgorithm, onScanProgress)
	if err != nil {
		o.failJob(ctx, run.id, fmt.Errorf("scan source: %w", err), release)
		return
	}
	o.emitter.Emit(newEvent(EventScanDone, run.id.String(), map[string]any{
		"file_count":  len(manifest.Files),
		"total_bytes": manifest.TotalBytes,
	}))

	// 3. migrating（进度 0 → progressShareMigrate，单位 bytes）
	if moved := o.advance(ctx, run, []domain.JobBaseState{domain.BaseStateRunning}, phasePtr(domain.PhaseMigrating), release); !moved {
		return
	}
	onMigrateProgress := func(doneBytes, totalBytes int64, currentFile string) {
		percent := int64(0)
		if totalBytes > 0 {
			percent = doneBytes * progressShareMigrate / totalBytes
		}
		message := progressMessageMigrating
		current := currentFile
		total := totalBytes
		throttler.Update(ctx, domain.ScanJobProgress{
			UnitsDone:       doneBytes,
			UnitsTotal:      &total,
			ProgressPercent: int16(percent),
			ProgressCurrent: &current,
			ProgressMessage: &message,
		})
	}
	if err := o.migrator.Migrate(ctx, run.id, manifest, onMigrateProgress); err != nil {
		o.failJob(ctx, run.id, fmt.Errorf("migrate: %w", err), release)
		return
	}

	// migrate 成功后把 manifest 落盘（含 hash 回填）
	// 落库失败必须 fail-fast：manifest_path 丢失会让清源永久不可用
	manifestPath, err := WriteManifest(run.targetPath, manifest)
	if err != nil {
		o.failJob(ctx, run.id, fmt.Errorf("write manifest: %w", err), release)
		return
	}
	patch, err := manifestPatch(manifestPath, true)
	if err != nil {
		o.failJob(ctx, run.id, err, release)
		return
	}
	if err := o.jobsRepo.MergePayload(ctx, run.id, patch); err != nil {
		o.failJob(ctx, run.id, fmt.Errorf("persist manifest_path: %w", err), release)
		return
	}

	// 4. verifying（进度 progressShareMigrate → 100，单位 bytes）
	if moved := o.advance(ctx, run, []domain.JobBaseState{domain.BaseStateRunning}, phasePtr(domain.PhaseVerifying), release); !moved {
		return
	}
	onVerifyProgress := func(doneBytes, totalBytes int64, currentFile string) {
		percent := progressShareMigrate
		if totalBytes > 0 {
			percent = progressShareMigrate + doneBytes*progressShareVerify/totalBytes
		}
		message := progressMessageVerifying
		current := currentFile
		total := totalBytes
		throttler.Update(ctx, domain.ScanJobProgress{
			UnitsDone:       doneBytes,
			UnitsTotal:      &total,
			ProgressPercent: int16(percent),
			ProgressCurrent: &current,
			ProgressMessage: &message,
		})
	}
	if err := o.verifier.Verify(ctx, run.id, manifest, onVerifyProgress); err != nil {
		o.failJob(ctx, run.id, fmt.Errorf("verify: %w", err), release)
		return
	}

	// 5. done（终态前强制 flush 100%；done 即归档完成，kind=migrate 消歧 archived 语义）
	archivedMessage := progressMessageArchived
	totalBytes := manifest.TotalBytes
	throttler.Flush(ctx, domain.ScanJobProgress{
		UnitsDone:       totalBytes,
		UnitsTotal:      &totalBytes,
		ProgressPercent: 100,
		ProgressMessage: &archivedMessage,
	})
	moved, err := o.transitionIf(ctx, run.id,
		[]domain.JobBaseState{domain.BaseStateRunning}, domain.BaseStateDone, nil, nil)
	if err != nil {
		o.failJob(ctx, run.id, err, release)
		return
	}
	if !moved {
		slog.Info("archive job no longer running at done, keep external state", "job_id", run.id)
		return
	}
	if err := o.projRepo.UpdateSalvageStage(ctx, run.projectID, domain.SalvageStageArchived); err != nil {
		slog.Warn("update project stage failed", "project_id", run.projectID, "err", err)
	}
	o.emitter.Emit(newEvent(EventArchived, run.id.String(), nil))
}

// failJob 是失败兜底：写 failed + error + 释放锁 + audit。
// 取消语义单独处理：cause 链上有 context.Canceled 时落 cancelled（用户主动关闭，不算失败）。
// 条件流转：仅 queued/running 可落终态，paused 行不得被晚到的失败/取消覆盖（pause 语义优先）。
func (o *Orchestrator) failJob(ctx context.Context, jobID uuid.UUID, cause error, release lock.ReleaseFunc) {
	errMsg := cause.Error()
	targetState := domain.BaseStateFailed
	if errors.Is(cause, context.Canceled) {
		targetState = domain.BaseStateCancelled
	}
	// ctx 可能已被取消，状态落库用独立 context 保证写入
	moved, err := o.transitionIf(context.Background(), jobID,
		[]domain.JobBaseState{domain.BaseStateQueued, domain.BaseStateRunning},
		targetState, nil, &errMsg)
	if err != nil {
		slog.Warn("mark terminal status failed", "job_id", jobID, "state", targetState, "err", err)
	}
	if release != nil {
		if rerr := release(context.Background()); rerr != nil {
			slog.Warn("release archive lock failed", "job_id", jobID, "err", rerr)
		}
	}
	if !moved {
		slog.Info("archive job no longer inflight-running, terminal not recorded",
			"job_id", jobID, "state", targetState, "cause", errMsg)
		return
	}
	if targetState == domain.BaseStateCancelled {
		o.emitter.Emit(newEvent(EventJobCancelled, jobID.String(), nil))
		return
	}
	o.emitter.Emit(newEvent(EventJobFailed, jobID.String(), map[string]any{
		"error": errMsg,
	}))
}

// advance 推进 runJob 的一个工序（条件流转到 running×phase）。
// 返回 false 表示 run 应立即终止：流转出错已走 failJob；未流转 = 行被外部暂停/取消，
// 保持外部状态不覆盖，锁由 runJob 的 defer release 释放。
func (o *Orchestrator) advance(ctx context.Context, run *jobRun, from []domain.JobBaseState, phase *domain.JobPhase, release lock.ReleaseFunc) bool {
	moved, err := o.transitionIf(ctx, run.id, from, domain.BaseStateRunning, phase, nil)
	if err != nil {
		o.failJob(ctx, run.id, err, release)
		return false
	}
	if !moved {
		slog.Info("archive job externally paused/cancelled, stop run",
			"job_id", run.id, "phase", phaseLabel(phase))
		return false
	}
	return true
}

// transitionIf 条件版 transition：仅当前 state ∈ from 时流转并发审计 + emit；
// 未命中返回 (false, nil)，由调用方决定是否终止执行。
func (o *Orchestrator) transitionIf(ctx context.Context, jobID uuid.UUID, from []domain.JobBaseState, state domain.JobBaseState, phase *domain.JobPhase, errMsg *string) (bool, error) {
	moved, err := o.jobsRepo.UpdateStateIf(ctx, jobID, from, state, phase, errMsg)
	if err != nil {
		return false, fmt.Errorf("update state %s: %w", state, err)
	}
	if !moved {
		return false, nil
	}
	payload := map[string]any{"state": string(state)}
	if phase != nil {
		payload["phase"] = string(*phase)
	}
	if errMsg != nil {
		payload["error"] = *errMsg
	}
	lane := domain.AuditLaneArchive
	related := jobID
	o.auditor.AppendGeneric(ctx, &domain.AuditEvent{
		Lane:      &lane,
		EventType: audit.EventStatusChanged,
		RelatedID: &related,
		Payload:   encodeAuditPayload(payload),
	})
	return true, nil
}

// transition 把 state×phase 流转落 DB + 发审计 + emit。
func (o *Orchestrator) transition(ctx context.Context, jobID uuid.UUID, state domain.JobBaseState, phase *domain.JobPhase, errMsg *string) error {
	if err := o.jobsRepo.UpdateState(ctx, jobID, state, phase, errMsg); err != nil {
		return fmt.Errorf("update state %s: %w", state, err)
	}
	payload := map[string]any{"state": string(state)}
	if phase != nil {
		payload["phase"] = string(*phase)
	}
	if errMsg != nil {
		payload["error"] = *errMsg
	}
	lane := domain.AuditLaneArchive
	related := jobID
	o.auditor.AppendGeneric(ctx, &domain.AuditEvent{
		Lane:      &lane,
		EventType: audit.EventStatusChanged,
		RelatedID: &related,
		Payload:   encodeAuditPayload(payload),
	})
	return nil
}

// encodeAuditPayload 把任意 payload 转为 json.RawMessage（失败兜底为 {}）。
func encodeAuditPayload(v any) json.RawMessage {
	if v == nil {
		return json.RawMessage("{}")
	}
	raw, err := json.Marshal(v)
	if err != nil {
		slog.Warn("encode audit payload failed", "err", err)
		return json.RawMessage("{}")
	}
	return raw
}

func (o *Orchestrator) registerCancel(jobID uuid.UUID, cancel context.CancelFunc) {
	o.mu.Lock()
	o.cancels[jobID] = cancel
	o.mu.Unlock()
}

func (o *Orchestrator) unregisterCancel(jobID uuid.UUID) {
	o.mu.Lock()
	delete(o.cancels, jobID)
	o.mu.Unlock()
}

// resolveTargetPath 计算目标路径: <root>/<project_short>_<jobid8>
// root 由 Submit 保证非空（前端选盘优先，配置默认兜底）；命名规则始终由后端唯一掌握。
func (o *Orchestrator) resolveTargetPath(jobID uuid.UUID, sourcePath, root string) string {
	base := filepath.Base(filepath.Clean(sourcePath))
	if base == "" || base == "." || base == string(filepath.Separator) {
		base = "project"
	}
	short := jobID.String()
	if len(short) > shortJobIDLen {
		short = short[:shortJobIDLen]
	}
	return filepath.Join(root, fmt.Sprintf("%s_%s", base, short))
}

// phasePtr 把 JobPhase 取地址（值常量无法直接 &）。
func phasePtr(p domain.JobPhase) *domain.JobPhase {
	return &p
}

// phaseLabel 把 *JobPhase 转可读串（nil → "<none>"）；仅用于日志/原因文案。
func phaseLabel(p *domain.JobPhase) string {
	if p == nil {
		return "<none>"
	}
	return string(*p)
}

// archivePhases 是 archive lane 的五道工序（running 期纵轴）；inflight 判定与 boot 扫地共用唯一定义。
func archivePhases() []domain.JobPhase {
	return []domain.JobPhase{
		domain.PhaseLocked,
		domain.PhaseScanning,
		domain.PhaseMigrating,
		domain.PhaseVerifying,
		domain.PhaseSourceDeleting,
	}
}

// isInflightPhase 判断 phase 是否落在五道工序内（running 中间态）。
func isInflightPhase(phase *domain.JobPhase) bool {
	if phase == nil {
		return false
	}
	for _, p := range archivePhases() {
		if p == *phase {
			return true
		}
	}
	return false
}

// isInflight 判断 job 是否允许 Cancel：running 且 phase ∈ 五工序，或 queued / paused。
func isInflight(job *domain.SalvageJob) bool {
	if job == nil {
		return false
	}
	if job.State == domain.BaseStateRunning {
		return isInflightPhase(job.Phase)
	}
	if job.State == domain.BaseStateQueued {
		return true
	}
	return job.State == domain.BaseStatePaused
}
