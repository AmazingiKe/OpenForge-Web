// Package radar — CompositionService
//
// 职责: 编排「项目构成扫描」全流程，并把每次扫描纳入 salvage_jobs 任务体系：
//       建 job → running → 扫描(进度双通道: DB throttler + SSE) → 落库 → done/failed/cancelled。
// 场景: 雷达 handler 的浅(shallow)/深(deep)两入口；全局 scan-all 录「伞行」+ 逐项目子行。
// 可替换性: 单例靠 JobsRepo 部分唯一索引（不再用内存锁）；判活/节流复用 scanjob 机制。
package radar

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
	"github.com/amazing-ike/forge_web/salvage_service/internal/scanjob"
)

// ErrCompositionRunning 表示该项目（或全局）已有扫描在跑，拒绝重入（映射自 JobsRepo 单例冲突）。
var ErrCompositionRunning = errors.New("composition scan already running")

// ScanBudgetsProvider 返回当前扫描预算（settings 表动态下发；每次扫描前拉一次即时生效）。
type ScanBudgetsProvider func(ctx context.Context) domain.ScanBudgets

// CompositionDeps 是 CompositionService 的注入依赖。
type CompositionDeps struct {
	Jobs              *repository.JobsRepo // 统一任务表入口（单例 / 进度 / 状态机）
	Projects          *repository.ProjectsRepo
	DirStats          *repository.ProjectDirStatsRepo
	SizeHistory       *repository.ProjectSizeHistoryRepo
	Factory           ListerFactory               // 建连工厂（TrueNAS）
	Scanner           *CompositionScanner         // 扫描算法
	Budgets           ScanBudgetsProvider         // 扫描预算（settings 动态；nil = 全用 Scanner 默认）
	Emitter           ProgressEmitter             // SSE 出口
	TranslateNAS      func(smbPath string) string // SMB → NAS 路径翻译（来自 config）
	HeartbeatInterval time.Duration               // 判活心跳周期（来自 config.JobLiveness，禁硬编码）
	Logger            *slog.Logger
}

// CompositionService 持有依赖并维护 inflight 任务的取消句柄（内存态，仅用于主动 cancel）。
type CompositionService struct {
	deps CompositionDeps
	log  *slog.Logger

	mu      sync.Mutex
	cancels map[uuid.UUID]context.CancelFunc // jobID → cancel，主动取消用
}

// NewCompositionService 构造服务。
func NewCompositionService(deps CompositionDeps) *CompositionService {
	logger := deps.Logger
	if logger == nil {
		logger = slog.Default()
	}
	return &CompositionService{
		deps:    deps,
		log:     logger.With("component", "radar.composition"),
		cancels: make(map[uuid.UUID]context.CancelFunc),
	}
}

// maxDepthForKind 把 lane kind 翻译成扫描深度策略（机制 vs 策略分离）。
func maxDepthForKind(kind domain.JobKind) int {
	if kind == domain.JobKindCompositionShallow {
		return compShallowMaxDepth
	}
	return 0 // deep：0 → Scanner 用 cfg 默认深扫
}

// StartProjectScan 同步建任务（占单例 → 冲突立即 409），异步执行扫描；返回新建 job。
func (s *CompositionService) StartProjectScan(ctx context.Context, projectID uuid.UUID, kind domain.JobKind) (*domain.SalvageJob, error) {
	pid := projectID
	job, err := s.createJob(ctx, &pid, kind, domain.ScavengeScanUnitLabel)
	if err != nil {
		return nil, err
	}
	go s.runJob(context.Background(), job, kind)
	return job, nil
}

// StartAllScan 同步建「伞行」任务（project_id=NULL），异步顺序扫描全部项目；返回伞行 job。
func (s *CompositionService) StartAllScan(ctx context.Context, kind domain.JobKind) (*domain.SalvageJob, error) {
	umbrella, err := s.createJob(ctx, nil, kind, domain.ScanJobUnitLabel) // 伞行以"项目数"量化
	if err != nil {
		return nil, err
	}
	go s.runAllScan(context.Background(), umbrella, kind)
	return umbrella, nil
}

// StopRun 仅取消进程内执行上下文，不写任何 DB 状态。
// pause 分派用：行状态由 handler 先行落 paused，这里只负责让 worker 真正停下。
// 返回是否找到在跑的句柄（false = 该 job 不在本进程执行中）。
func (s *CompositionService) StopRun(jobID uuid.UUID) bool {
	s.mu.Lock()
	cancel := s.cancels[jobID]
	s.mu.Unlock()
	if cancel == nil {
		return false
	}
	cancel()
	return true
}

// Cancel 取消 inflight 构成扫描：触发内存 cancel + DB 标 cancelled（幂等）。
func (s *CompositionService) Cancel(ctx context.Context, jobID uuid.UUID) error {
	s.StopRun(jobID)
	_, err := s.deps.Jobs.UpdateStateIf(ctx, jobID,
		[]domain.JobBaseState{domain.BaseStateQueued, domain.BaseStateRunning, domain.BaseStatePaused},
		domain.BaseStateCancelled, nil, nil)
	return err
}

// createJob 插入一条 composition 任务；单例冲突映射为 ErrCompositionRunning。
func (s *CompositionService) createJob(ctx context.Context, projectID *uuid.UUID, kind domain.JobKind, unitLabel string) (*domain.SalvageJob, error) {
	job, err := s.deps.Jobs.Insert(ctx, domain.SalvageJobInsert{
		Lane:             domain.JobLaneComposition,
		Kind:             kind,
		SalvageProjectID: projectID,
		TriggeredBy:      domain.ScanJobTriggerManual,
		UnitLabel:        unitLabel,
	})
	if err != nil {
		if errors.Is(err, repository.ErrJobAlreadyInflight) {
			return nil, ErrCompositionRunning
		}
		return nil, fmt.Errorf("create composition job: %w", err)
	}
	return job, nil
}

// runJob 执行单项目扫描的完整生命周期（running → 扫描 → 落库 → done/failed/cancelled）。
func (s *CompositionService) runJob(parent context.Context, job *domain.SalvageJob, kind domain.JobKind) {
	ctx, cancel := context.WithCancel(parent)
	s.trackCancel(job.ID, cancel)
	defer s.untrackCancel(job.ID)
	defer cancel()

	if job.SalvageProjectID == nil {
		s.failJob(job.ID, "composition project job missing project_id")
		return
	}
	projectID := *job.SalvageProjectID

	// 条件流转：仅 queued 可进 running；已被暂停/取消的行不得复活（防 pause 竞态覆盖）
	moved, err := s.deps.Jobs.UpdateStateIf(ctx, job.ID,
		[]domain.JobBaseState{domain.BaseStateQueued}, domain.BaseStateRunning, nil, nil)
	if err != nil {
		s.log.Warn("composition job → running failed", "job_id", job.ID, "err", err)
		return
	}
	if !moved {
		s.log.Info("composition job no longer queued, skip run", "job_id", job.ID)
		return
	}
	stopHB := scanjob.StartHeartbeat(ctx, s.deps.Jobs, job.ID, s.deps.HeartbeatInterval)
	defer stopHB()

	project, err := s.deps.Projects.GetByID(ctx, projectID)
	if err != nil {
		s.failJob(job.ID, fmt.Sprintf("get project: %v", err))
		return
	}
	nasPath := s.deps.TranslateNAS(project.Path)

	s.emit(EventCompositionStarted, projectID.String(), map[string]any{
		"project_id":   projectID.String(),
		"project_code": project.DisplayName,
		"nas_path":     nasPath,
		"job_id":       job.ID.String(),
		"kind":         string(kind),
	})

	throttler := scanjob.NewThrottler(s.deps.Jobs, job.ID, scanjob.ThrottlerConfig{})
	comp, err := s.scanOne(ctx, projectID, nasPath, maxDepthForKind(kind), throttler)
	if err != nil {
		if ctx.Err() != nil {
			// 被暂停/取消打断：状态由分派方负责（paused/cancelled），不得覆盖成 failed
			return
		}
		s.emit(EventCompositionFailed, projectID.String(), map[string]any{
			"project_id": projectID.String(), "job_id": job.ID.String(), "error": err.Error(),
		})
		s.failJob(job.ID, err.Error())
		return
	}
	if ctx.Err() != nil {
		// 被取消：状态已由 Cancel 置 cancelled，不落库（幂等重启，下次从头重扫）
		return
	}

	if err := s.persist(context.Background(), comp); err != nil {
		s.emit(EventCompositionFailed, projectID.String(), map[string]any{
			"project_id": projectID.String(), "job_id": job.ID.String(), "error": err.Error(),
		})
		s.failJob(job.ID, fmt.Sprintf("persist composition: %v", err))
		return
	}

	full := int16(100)
	var msg string
	if comp.Partial {
		msg = fmt.Sprintf("已扫 %d 文件 / %d 目录（部分：%s，体积为下界）", comp.FileCount, comp.DirCount, comp.StopReason)
	} else {
		msg = fmt.Sprintf("已扫 %d 文件 / %d 目录", comp.FileCount, comp.DirCount)
	}
	throttler.Flush(context.Background(), domain.ScanJobProgress{
		UnitsDone: comp.FileCount, ProgressPercent: full, ProgressMessage: &msg,
	})
	if _, err := s.deps.Jobs.UpdateStateIf(context.Background(), job.ID,
		[]domain.JobBaseState{domain.BaseStateRunning}, domain.BaseStateDone, nil, nil); err != nil {
		s.log.Warn("composition job → done failed", "job_id", job.ID, "err", err)
	}
	s.emit(EventCompositionDone, projectID.String(), map[string]any{
		"project_id":  projectID.String(),
		"job_id":      job.ID.String(),
		"total_bytes": comp.TotalBytes,
		"file_count":  comp.FileCount,
		"dir_count":   comp.DirCount,
		"partial":     comp.Partial,
		"stop_reason": comp.StopReason,
	})
}

// runAllScan 顺序扫描全部项目（每项目内部已并发，跨项目串行以免叠加 NAS 负载）。
func (s *CompositionService) runAllScan(parent context.Context, umbrella *domain.SalvageJob, kind domain.JobKind) {
	ctx, cancel := context.WithCancel(parent)
	s.trackCancel(umbrella.ID, cancel)
	defer s.untrackCancel(umbrella.ID)
	defer cancel()

	moved, err := s.deps.Jobs.UpdateStateIf(ctx, umbrella.ID,
		[]domain.JobBaseState{domain.BaseStateQueued}, domain.BaseStateRunning, nil, nil)
	if err != nil {
		s.log.Warn("composition umbrella → running failed", "job_id", umbrella.ID, "err", err)
		return
	}
	if !moved {
		s.log.Info("composition umbrella no longer queued, skip run", "job_id", umbrella.ID)
		return
	}
	stopHB := scanjob.StartHeartbeat(ctx, s.deps.Jobs, umbrella.ID, s.deps.HeartbeatInterval)
	defer stopHB()

	projects, err := s.listAllProjects(ctx)
	if err != nil {
		s.failJob(umbrella.ID, fmt.Sprintf("list projects: %v", err))
		return
	}
	total := int64(len(projects))
	s.emit(EventCompositionAllStarted, umbrella.ID.String(), map[string]any{"total": total})
	throttler := scanjob.NewThrottler(s.deps.Jobs, umbrella.ID, scanjob.ThrottlerConfig{})

	var done, partial, failed int64
	for i, p := range projects {
		if ctx.Err() != nil {
			break
		}
		// 扫描前先把"当前项目"写进伞行进度，让前端看到正在扫谁
		idx := int64(i + 1)
		cur := p.DisplayName
		tot := total
		startPct := int16(0)
		if total > 0 {
			startPct = int16((idx - 1) * 100 / total)
		}
		startMsg := fmt.Sprintf("正在扫描 %d/%d · %s", idx, total, p.DisplayName)
		throttler.Update(ctx, domain.ScanJobProgress{
			UnitsDone: done + partial + failed, UnitsTotal: &tot, ProgressPercent: startPct,
			ProgressCurrent: &cur, ProgressMessage: &startMsg,
		})

		// scan-all = 单个伞任务：单项目扫描不再单独建 job，只刷新伞行进度
		comp, scanErr := s.scanProjectInto(ctx, p.ID, kind)
		var stopReason string
		if scanErr != nil {
			failed++
			s.log.Warn("composition scan-all: project failed", "project_id", p.ID, "err", scanErr)
		} else if comp.Partial {
			// 大项目被安全阀截断：size 仅为下界（size_complete=false 已落库），单独计数不冒充完整
			partial++
			stopReason = comp.StopReason
			s.log.Warn("composition scan-all: project partial", "project_id", p.ID,
				"project", p.DisplayName, "stop_reason", comp.StopReason)
		} else {
			done++
		}
		s.emit(EventCompositionAllProgress, umbrella.ID.String(), map[string]any{
			"total": total, "done": done, "partial": partial, "failed": failed,
			"current": p.DisplayName, "index": i + 1, "stop_reason": stopReason,
		})
	}

	if ctx.Err() != nil {
		return // 被取消：状态由 Cancel 置 cancelled
	}
	full := int16(100)
	fmsg := fmt.Sprintf("完成 %d · 部分 %d · 失败 %d", done, partial, failed)
	ftot := total
	throttler.Flush(context.Background(), domain.ScanJobProgress{
		UnitsDone: total, UnitsTotal: &ftot, ProgressPercent: full, ProgressMessage: &fmsg,
	})
	if _, err := s.deps.Jobs.UpdateStateIf(context.Background(), umbrella.ID,
		[]domain.JobBaseState{domain.BaseStateRunning}, domain.BaseStateDone, nil, nil); err != nil {
		s.log.Warn("composition umbrella → done failed", "job_id", umbrella.ID, "err", err)
	}
	s.emit(EventCompositionAllDone, umbrella.ID.String(), map[string]any{
		"total": total, "done": done, "partial": partial, "failed": failed,
	})
}

// scanProjectInto 为 scan-all 逐项目执行「扫描 + 落库」，不单独建 job（进度归伞行）。
// 与 runJob 的区别：无 job 生命周期、无文件级 DB 进度（throttler=nil），失败只回错给伞行计数。
// 返回扫描结果供伞行区分「完整 / 部分（安全阀截断）」。
func (s *CompositionService) scanProjectInto(ctx context.Context, projectID uuid.UUID, kind domain.JobKind) (*domain.Composition, error) {
	project, err := s.deps.Projects.GetByID(ctx, projectID)
	if err != nil {
		return nil, fmt.Errorf("get project: %w", err)
	}
	nasPath := s.deps.TranslateNAS(project.Path)
	comp, err := s.scanOne(ctx, projectID, nasPath, maxDepthForKind(kind), nil)
	if err != nil {
		return nil, err
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if err := s.persist(context.Background(), comp); err != nil {
		return nil, err
	}
	return comp, nil
}

// scanBudgets 拉当前扫描预算；未注入 provider 时返回全默认。
func (s *CompositionService) scanBudgets(ctx context.Context) domain.ScanBudgets {
	if s.deps.Budgets == nil {
		return domain.ScanBudgets{}.WithDefaults()
	}
	return s.deps.Budgets(ctx).WithDefaults()
}

// scanOne 建连 → 扫描（进度回调转 DB throttler + SSE）→ 关连接。
func (s *CompositionService) scanOne(ctx context.Context, projectID uuid.UUID, nasPath string, maxDepth int, throttler *scanjob.Throttler) (*domain.Composition, error) {
	lister, cleanup, err := s.deps.Factory(ctx)
	if err != nil {
		return nil, fmt.Errorf("connect nas: %w", err)
	}
	defer func() {
		if cleanup != nil {
			_ = cleanup()
		}
	}()

	budgets := s.scanBudgets(ctx)
	params := ScanParams{
		MaxDepth:   maxDepth,
		WalkBudget: time.Duration(budgets.CompositionWalkBudgetSec) * time.Second,
		MaxRPC:     budgets.CompositionMaxRPC,
	}

	onProgress := func(files, dirs int64) {
		// throttler 为 nil 时（scan-all 逐项目）只发 SSE，不写单项目 DB 进度（进度归伞行）
		if throttler != nil {
			msg := fmt.Sprintf("已扫 %d 文件 / %d 目录", files, dirs)
			throttler.Update(ctx, domain.ScanJobProgress{UnitsDone: files, ProgressMessage: &msg})
		}
		s.emit(EventCompositionProgress, projectID.String(), map[string]any{
			"project_id": projectID.String(),
			"files":      files,
			"dirs":       dirs,
		})
	}
	return s.deps.Scanner.Scan(ctx, lister, projectID, nasPath, params, onProgress)
}

// persist 把构成结果写三处：主表 JSONB + dir_stats + size_history。
func (s *CompositionService) persist(ctx context.Context, comp *domain.Composition) error {
	if err := s.deps.Projects.UpdateComposition(ctx, comp); err != nil {
		return fmt.Errorf("update main: %w", err)
	}
	if err := s.deps.DirStats.ReplaceForProject(ctx, comp.SalvageProjectID, comp.TopDirs); err != nil {
		return fmt.Errorf("replace dir_stats: %w", err)
	}
	if err := s.deps.SizeHistory.Append(ctx, comp.SalvageProjectID, comp.TotalBytes, comp.FileCount); err != nil {
		return fmt.Errorf("append size_history: %w", err)
	}
	return nil
}

// listAllProjects 分页拉全部项目（List 默认上限 200，循环到取空）。
func (s *CompositionService) listAllProjects(ctx context.Context) ([]*domain.ProjectEntry, error) {
	const pageSize int32 = 200
	var (
		out    []*domain.ProjectEntry
		offset int32
	)
	for {
		page, err := s.deps.Projects.List(ctx, domain.ProjectListFilter{Limit: pageSize, Offset: offset})
		if err != nil {
			return nil, err
		}
		out = append(out, page...)
		if int32(len(page)) < pageSize {
			break
		}
		offset += pageSize
	}
	return out, nil
}

// failJob 把任务标记为 failed（background ctx 确保即便取消也能落库）。
// 条件流转：仅 queued/running 可落 failed，paused/cancelled 行不得被晚到的失败覆盖。
func (s *CompositionService) failJob(id uuid.UUID, msg string) {
	moved, err := s.deps.Jobs.UpdateStateIf(context.Background(), id,
		[]domain.JobBaseState{domain.BaseStateQueued, domain.BaseStateRunning},
		domain.BaseStateFailed, nil, &msg)
	if err != nil {
		s.log.Warn("composition job → failed update error", "job_id", id, "err", err)
		return
	}
	if !moved {
		s.log.Info("composition job not inflight-running, failed not recorded", "job_id", id, "msg", msg)
	}
}

func (s *CompositionService) trackCancel(id uuid.UUID, cancel context.CancelFunc) {
	s.mu.Lock()
	s.cancels[id] = cancel
	s.mu.Unlock()
}

func (s *CompositionService) untrackCancel(id uuid.UUID) {
	s.mu.Lock()
	delete(s.cancels, id)
	s.mu.Unlock()
}

// emit 安全发事件（emitter 为 nil 时静默）。
func (s *CompositionService) emit(eventType, jobID string, payload map[string]any) {
	if s.deps.Emitter == nil {
		return
	}
	s.deps.Emitter.Emit(ProgressEvent{
		Type:      eventType,
		Lane:      LaneRadar,
		JobID:     jobID,
		Payload:   payload,
		EmittedAt: time.Now().UTC(),
	})
}
