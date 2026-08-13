// Package dirscan — Service
//
// 职责: 编排目录扫描全流程，纳入 salvage_jobs 任务体系：
//
//	建 job(scavenge lane, kind=shallow/deep) → running → 扫描(DB throttler 进度) → 落库 → done/failed/cancelled。
//
// 场景: api/dirscan handler 触发；解耦归档项目，输入仅路径 + 深度。
// 可替换性: 复用 JobsRepo（会话/状态机/进度）+ ScavengeDirsRepo（产物）+ scanjob（节流/心跳）。
package dirscan

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"path/filepath"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/audit"
	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
	"github.com/amazing-ike/forge_web/salvage_service/internal/scanjob"
)

// Deps 是 Service 的注入依赖。
type Deps struct {
	Jobs              *repository.JobsRepo
	Dirs              *repository.ScavengeDirsRepo
	Projects          *repository.ProjectsRepo // 扫描对齐(align)反查活动项目 + 读构成快照；nil 时 align 端点返回明确错误
	Scanner           *Scanner
	Audit             *audit.Logger // 删除/迁移追责日志；nil 安全（仅跳过审计）
	HeartbeatInterval time.Duration
	Logger            *slog.Logger
}

// Service 编排目录扫描并维护 inflight 取消句柄（进程内）。
type Service struct {
	deps Deps
	log  *slog.Logger

	mu      sync.Mutex
	cancels map[uuid.UUID]context.CancelFunc
}

// NewService 构造服务。
func NewService(deps Deps) *Service {
	logger := deps.Logger
	if logger == nil {
		logger = slog.Default()
	}
	return &Service{
		deps:    deps,
		log:     logger.With("component", "dirscan"),
		cancels: make(map[uuid.UUID]context.CancelFunc),
	}
}

// payloadWrap 是 salvage_jobs.payload 的 scavenge 子键包络。
type payloadWrap struct {
	Scavenge domain.DirScanPayload `json:"scavenge"`
}

// StartScan 同步建任务，异步执行扫描；返回新建 job。
func (s *Service) StartScan(ctx context.Context, rootPath string, depth domain.DirScanDepth, createdBy *string) (*domain.SalvageJob, error) {
	payload, err := json.Marshal(payloadWrap{Scavenge: domain.DirScanPayload{RootPath: rootPath, Depth: depth}})
	if err != nil {
		return nil, fmt.Errorf("marshal dir-scan payload: %w", err)
	}
	job, err := s.deps.Jobs.Insert(ctx, domain.SalvageJobInsert{
		Lane:        domain.JobLaneScavenge,
		Kind:        depth.AsKind(),
		TriggeredBy: domain.ScanJobTriggerManual,
		UnitLabel:   domain.DirScanUnitLabel,
		CreatedBy:   createdBy,
		Payload:     payload,
	})
	if err != nil {
		return nil, fmt.Errorf("create dir-scan job: %w", err)
	}
	go s.runScan(context.Background(), job, rootPath, depth)
	return job, nil
}

// runScan 执行单次扫描的完整生命周期。
func (s *Service) runScan(parent context.Context, job *domain.SalvageJob, rootPath string, depth domain.DirScanDepth) {
	ctx, cancel := context.WithCancel(parent)
	s.trackCancel(job.ID, cancel)
	defer s.untrackCancel(job.ID)
	defer cancel()

	// 条件流转：仅 queued 可进 running；已被暂停/取消的行不得复活（防 pause 竞态覆盖）
	moved, err := s.deps.Jobs.UpdateStateIf(ctx, job.ID,
		[]domain.JobBaseState{domain.BaseStateQueued}, domain.BaseStateRunning, nil, nil)
	if err != nil {
		s.log.Warn("dir-scan → running failed", "job_id", job.ID, "err", err)
		return
	}
	if !moved {
		s.log.Info("dir-scan no longer queued, skip run", "job_id", job.ID)
		return
	}
	stopHB := scanjob.StartHeartbeat(ctx, s.deps.Jobs, job.ID, s.deps.HeartbeatInterval)
	defer stopHB()
	throttler := scanjob.NewThrottler(s.deps.Jobs, job.ID, scanjob.ThrottlerConfig{})

	nodes, err := s.deps.Scanner.Scan(ctx, rootPath, depth, func(dirsWalked int64) {
		msg := fmt.Sprintf("已扫 %d 个目录", dirsWalked)
		throttler.Update(ctx, domain.ScanJobProgress{UnitsDone: dirsWalked, ProgressMessage: &msg})
	})
	if ctx.Err() != nil {
		// 被取消：状态已由 Cancel 置 cancelled，不落库
		return
	}
	if err != nil {
		s.failJob(job.ID, err.Error())
		return
	}

	if _, err := s.deps.Dirs.BulkInsert(context.Background(), job.ID, nodes); err != nil {
		s.failJob(job.ID, fmt.Sprintf("persist dirs: %v", err))
		return
	}

	total := int64(len(nodes))
	msg := fmt.Sprintf("扫描完成：%d 个目录", total)
	throttler.Flush(context.Background(), domain.ScanJobProgress{
		UnitsDone: total, UnitsTotal: &total, ProgressPercent: 100, ProgressMessage: &msg,
	})
	if _, err := s.deps.Jobs.UpdateStateIf(context.Background(), job.ID,
		[]domain.JobBaseState{domain.BaseStateRunning}, domain.BaseStateDone, nil, nil); err != nil {
		s.log.Warn("dir-scan → done failed", "job_id", job.ID, "err", err)
	}
}

// StopRun 仅取消进程内执行上下文，不写任何 DB 状态。
// pause 分派用：行状态由 handler 先行落 paused，这里只负责让 worker 真正停下。
// 返回是否找到在跑的句柄（false = 该 job 不在本进程执行中）。
func (s *Service) StopRun(jobID uuid.UUID) bool {
	s.mu.Lock()
	cancel := s.cancels[jobID]
	s.mu.Unlock()
	if cancel == nil {
		return false
	}
	cancel()
	return true
}

// Cancel 取消 inflight 扫描：进程内 cancel + DB 条件流转 cancelled（幂等）。
func (s *Service) Cancel(ctx context.Context, jobID uuid.UUID) error {
	s.StopRun(jobID)
	_, err := s.deps.Jobs.UpdateStateIf(ctx, jobID,
		[]domain.JobBaseState{domain.BaseStateQueued, domain.BaseStateRunning, domain.BaseStatePaused},
		domain.BaseStateCancelled, nil, nil)
	return err
}

// ListScans 拉目录扫描会话（lane=scavenge 且 kind in shallow/deep，排除旧 kind=scan）。
func (s *Service) ListScans(ctx context.Context, limit int32) ([]*domain.SalvageJob, error) {
	lane := domain.JobLaneScavenge
	if limit <= 0 {
		limit = 100
	}
	jobs, err := s.deps.Jobs.List(ctx, domain.SalvageJobListFilter{Lane: &lane, Limit: limit})
	if err != nil {
		return nil, err
	}
	out := make([]*domain.SalvageJob, 0, len(jobs))
	for _, j := range jobs {
		if j.Kind == domain.JobKind(domain.DirScanDepthShallow) || j.Kind == domain.JobKind(domain.DirScanDepthDeep) {
			out = append(out, j)
		}
	}
	return out, nil
}

// cleanupScanSnapshot 把已删除/已迁走的目录（含子树）从扫描快照表清掉，
// 让前端任务完成后重拉的目录列表反映真实现状；失败仅告警（审计已留底，不影响任务终态）。
func (s *Service) cleanupScanSnapshot(scanID uuid.UUID, removedPaths []string) {
	if len(removedPaths) == 0 {
		return
	}
	n, err := s.deps.Dirs.DeleteByScanPathPrefix(
		context.Background(), scanID, removedPaths, string(filepath.Separator))
	if err != nil {
		s.log.Warn("cleanup scan snapshot failed", "scan_id", scanID, "err", err)
		return
	}
	s.log.Info("scan snapshot cleaned", "scan_id", scanID, "targets", len(removedPaths), "rows", n)
}

// failJob 标记任务 failed（background ctx 确保即便取消也能落终态）。
// 条件流转：仅 queued/running 可落 failed，paused/cancelled 行不得被晚到的失败覆盖。
func (s *Service) failJob(id uuid.UUID, msg string) {
	moved, err := s.deps.Jobs.UpdateStateIf(context.Background(), id,
		[]domain.JobBaseState{domain.BaseStateQueued, domain.BaseStateRunning},
		domain.BaseStateFailed, nil, &msg)
	if err != nil {
		s.log.Warn("dir-scan → failed update error", "job_id", id, "err", err)
		return
	}
	if !moved {
		s.log.Info("scavenge job not inflight-running, failed not recorded", "job_id", id, "msg", msg)
	}
}

func (s *Service) trackCancel(id uuid.UUID, cancel context.CancelFunc) {
	s.mu.Lock()
	s.cancels[id] = cancel
	s.mu.Unlock()
}

func (s *Service) untrackCancel(id uuid.UUID) {
	s.mu.Lock()
	delete(s.cancels, id)
	s.mu.Unlock()
}
