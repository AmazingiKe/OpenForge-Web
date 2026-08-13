// Package radar — ProjectDeleteService
//
// 职责: 编排「活动项目删除（回收站）」全流程，纳入 salvage_jobs 任务体系：
//
//	五道护栏（深扫凭证新鲜 / 未手动锁定 / 非使用中 / confirm_name / 项目级锁互斥）
//	→ 建 job(scavenge lane, kind=project_delete) → 移入活动根 .salvage_trash → 项目标 source_deleted。
//
// 场景: api/radar handler 的 DELETE /projects/{id} 触发；只进回收站，不物理删。
// 可替换性: 复用 JobsRepo（状态机/进度）+ ProjectsRepo（阶段流转）+ lock.Service（互斥）。
package radar

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"time"

	"encoding/json"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/lock"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// 活动项目删除的护栏错误：handler 逐一映射为语义化 HTTP 状态码。
var (
	ErrDeepScanRequired      = errors.New("radar: fresh deep composition scan required before delete")
	ErrProjectManuallyLocked = errors.New("radar: project is manually locked")
	ErrProjectInUse          = errors.New("radar: project is in use")
	ErrDeleteConfirmMismatch = errors.New("radar: confirm_name mismatch")
)

// projectDeletePayload 是 salvage_jobs.payload 的 project_delete 子键。
type projectDeletePayload struct {
	SourcePath string `json:"source_path"`
	TrashPath  string `json:"trash_path"`
}

type projectDeletePayloadWrap struct {
	ProjectDelete projectDeletePayload `json:"project_delete"`
}

// ProjectDeleteDeps 是 ProjectDeleteService 的注入依赖。
type ProjectDeleteDeps struct {
	Jobs         *repository.JobsRepo
	Projects     *repository.ProjectsRepo
	Locks        *lock.Service // 项目级锁：手动锁校验 + 删除期互斥；nil 时删除端点不可用
	TrashDirName string        // 回收站目录名（cfg.ScavengeQuarantineDir，与整理面板软删同名对齐）
	Logger       *slog.Logger
}

// ProjectDeleteService 持有依赖，编排活动项目删除。
type ProjectDeleteService struct {
	deps ProjectDeleteDeps
	log  *slog.Logger
}

// NewProjectDeleteService 构造服务。
func NewProjectDeleteService(deps ProjectDeleteDeps) *ProjectDeleteService {
	logger := deps.Logger
	if logger == nil {
		logger = slog.Default()
	}
	return &ProjectDeleteService{
		deps: deps,
		log:  logger.With("component", "radar.project_delete"),
	}
}

// Start 同步过全部护栏并建任务，异步执行移入回收站；返回新建 job。
func (s *ProjectDeleteService) Start(ctx context.Context, projectID uuid.UUID, confirmName string, createdBy *string) (*domain.SalvageJob, error) {
	project, err := s.deps.Projects.GetByID(ctx, projectID)
	if err != nil {
		return nil, err
	}

	// 护栏 1: confirm_name 必须与项目名完全一致（对齐归档清源的防呆模式）
	if confirmName != project.DisplayName {
		return nil, ErrDeleteConfirmMismatch
	}
	// 护栏 2: 使用中的项目不许删
	if project.LiveStatus == domain.LiveStatusInUse {
		return nil, ErrProjectInUse
	}
	// 护栏 3: 手动锁定的项目不许删
	locked, err := s.deps.Locks.IsManuallyLocked(ctx, projectID)
	if err != nil {
		return nil, fmt.Errorf("check manual lock: %w", err)
	}
	if locked {
		return nil, ErrProjectManuallyLocked
	}
	// 护栏 4: 深扫凭证必须存在且晚于项目最后修改（扫完又变过 = 凭证过期）
	fresh, err := s.deps.Jobs.HasFreshDeepComposition(ctx, projectID, project.LatestMtime)
	if err != nil {
		return nil, err
	}
	if !fresh {
		return nil, ErrDeepScanRequired
	}

	trashPath := s.trashDestFor(project)
	payload, err := json.Marshal(projectDeletePayloadWrap{ProjectDelete: projectDeletePayload{
		SourcePath: project.Path,
		TrashPath:  trashPath,
	}})
	if err != nil {
		return nil, fmt.Errorf("marshal project_delete payload: %w", err)
	}

	pid := projectID
	job, err := s.deps.Jobs.Insert(ctx, domain.SalvageJobInsert{
		Lane:             domain.JobLaneScavenge,
		Kind:             domain.JobKindProjectDelete,
		SalvageProjectID: &pid,
		TriggeredBy:      domain.ScanJobTriggerManual,
		UnitLabel:        domain.ProjectDeleteUnitLabel,
		CreatedBy:        createdBy,
		Payload:          payload,
	})
	if err != nil {
		return nil, fmt.Errorf("create project_delete job: %w", err)
	}

	go s.run(context.Background(), job, project, trashPath)
	return job, nil
}

// trashDestFor 计算回收站落点：活动根/.salvage_trash/<批次时间戳>_<项目名>（同卷 rename 零拷贝）。
func (s *ProjectDeleteService) trashDestFor(project *domain.ProjectEntry) string {
	batch := time.Now().Format("20060102-150405")
	return filepath.Join(project.ActiveRoot, s.deps.TrashDirName, fmt.Sprintf("%s_%s", batch, project.DisplayName))
}

// run 执行移入回收站的完整生命周期（护栏 5: 项目级 scavenge 锁互斥归档等并发动作）。
func (s *ProjectDeleteService) run(ctx context.Context, job *domain.SalvageJob, project *domain.ProjectEntry, trashPath string) {
	moved, err := s.deps.Jobs.UpdateStateIf(ctx, job.ID,
		[]domain.JobBaseState{domain.BaseStateQueued}, domain.BaseStateRunning, nil, nil)
	if err != nil {
		s.log.Warn("project_delete → running failed", "job_id", job.ID, "err", err)
		return
	}
	if !moved {
		s.log.Info("project_delete no longer queued, skip run", "job_id", job.ID)
		return
	}

	release, err := s.deps.Locks.AcquireForScavenge(ctx, project.ID, job.ID, "radar.project_delete")
	if err != nil {
		s.failJob(job.ID, fmt.Sprintf("acquire project lock: %v", err))
		return
	}
	defer func() {
		if rerr := release(context.Background()); rerr != nil {
			s.log.Warn("release project_delete lock failed", "job_id", job.ID, "err", rerr)
		}
	}()

	if mkErr := os.MkdirAll(filepath.Dir(trashPath), 0o755); mkErr != nil {
		s.failJob(job.ID, fmt.Sprintf("创建回收站目录失败: %v", mkErr))
		return
	}
	// 同卷 rename：整项目瞬时移动，无复制成本；失败即失败，不做跨卷退化（活动根即回收站所在卷）
	if rnErr := os.Rename(project.Path, trashPath); rnErr != nil {
		s.failJob(job.ID, fmt.Sprintf("移入回收站失败: %v", rnErr))
		return
	}

	if upErr := s.deps.Projects.UpdateSalvageStage(context.Background(), project.ID, domain.SalvageStageSourceDeleted); upErr != nil {
		s.log.Warn("update project stage failed", "project_id", project.ID, "err", upErr)
	}

	msg := fmt.Sprintf("已移入回收站: %s", trashPath)
	done := int64(1)
	if progErr := s.deps.Jobs.UpdateProgress(context.Background(), job.ID, domain.ScanJobProgress{
		UnitsDone: done, UnitsTotal: &done, ProgressPercent: 100, ProgressMessage: &msg,
	}); progErr != nil {
		s.log.Warn("project_delete progress update failed", "job_id", job.ID, "err", progErr)
	}
	if _, doneErr := s.deps.Jobs.UpdateStateIf(context.Background(), job.ID,
		[]domain.JobBaseState{domain.BaseStateRunning}, domain.BaseStateDone, nil, &msg); doneErr != nil {
		s.log.Warn("project_delete → done failed", "job_id", job.ID, "err", doneErr)
	}
	s.log.Info("project moved to trash", "project_id", project.ID, "trash_path", trashPath)
}

// failJob 条件落 failed（仅 queued/running 可流转，paused/cancelled 不覆盖）。
func (s *ProjectDeleteService) failJob(id uuid.UUID, msg string) {
	moved, err := s.deps.Jobs.UpdateStateIf(context.Background(), id,
		[]domain.JobBaseState{domain.BaseStateQueued, domain.BaseStateRunning},
		domain.BaseStateFailed, nil, &msg)
	if err != nil {
		s.log.Warn("project_delete → failed update error", "job_id", id, "err", err)
		return
	}
	if !moved {
		s.log.Info("project_delete not inflight-running, failed not recorded", "job_id", id, "msg", msg)
	}
}
