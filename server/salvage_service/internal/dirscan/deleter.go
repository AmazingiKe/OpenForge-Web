// Package dirscan — Deleter（阶段二：清扫删除编排）
//
// 职责: 在某次扫描结果上对选中目录执行删除，纳入 salvage_jobs 任务体系：
//
//	建 job(scavenge lane, kind=delete) → running → 逐路径护栏校验 + 删除(trash/permanent)
//	→ 进度落库 → done/partial/failed；全程审计追责。
//
// 场景: api/dirscan handler 的 POST /dir-scans/delete 触发。
// 可替换性: 复用 JobsRepo（会话/状态机/进度）+ ScavengeDirsRepo（结果集白名单）+ guard（护栏）。
package dirscan

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/audit"
	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// deletePayloadWrap 是 salvage_jobs.payload 的 scavenge_delete 子键包络。
type deletePayloadWrap struct {
	ScavengeDelete domain.DirDeletePayload `json:"scavenge_delete"`
}

// StartDelete 同步建删除任务，异步执行删除；返回新建 job。
//
// 入参 scanID 指向一次已完成的扫描会话：其 root_path 即删除白名单边界，
// 其目录结果集即唯一允许删除的路径全集（护栏第 1 关）。
// mode 为 trash/permanent 时 targets 由调用方显式给出；为 rule/smart 时见 StartRuleDelete/StartSmartDelete。
func (s *Service) StartDelete(ctx context.Context, scanID uuid.UUID, mode domain.DeleteMode, targets []string, createdBy *string) (*domain.SalvageJob, error) {
	if !mode.Valid() {
		return nil, fmt.Errorf("invalid delete mode: %q", mode)
	}
	if mode.IsSelector() {
		return nil, fmt.Errorf("mode %q 须经 StartRuleDelete/StartSmartDelete 选取目标，不接受外部 targets", mode)
	}
	if len(targets) == 0 {
		return nil, fmt.Errorf("no targets to delete")
	}
	return s.startDeleteWithTargets(ctx, scanID, mode, targets, createdBy)
}

// StartRuleDelete 按 RuleSpec 在扫描结果集内选取目标后执行删除（落地走软删，可恢复）。
func (s *Service) StartRuleDelete(ctx context.Context, scanID uuid.UUID, spec domain.RuleSpec, createdBy *string) (*domain.SalvageJob, error) {
	dirs, err := s.deps.Dirs.ListByScan(ctx, scanID)
	if err != nil {
		return nil, fmt.Errorf("load scan dirs: %w", err)
	}
	targets, err := selectByRule(dirs, spec)
	if err != nil {
		return nil, err
	}
	if len(targets) == 0 {
		return nil, fmt.Errorf("规则未命中任何目录")
	}
	return s.startDeleteWithTargets(ctx, scanID, domain.DeleteModeRule.Landing(), targets, createdBy)
}

// StartSmartDelete 智能识别版本号 / 缓存目录在结果集内生成候选后执行删除（落地走软删，可恢复）。
func (s *Service) StartSmartDelete(ctx context.Context, scanID uuid.UUID, createdBy *string) (*domain.SalvageJob, error) {
	dirs, err := s.deps.Dirs.ListByScan(ctx, scanID)
	if err != nil {
		return nil, fmt.Errorf("load scan dirs: %w", err)
	}
	targets := selectSmart(dirs)
	if len(targets) == 0 {
		return nil, fmt.Errorf("智能识别未发现可回收目录")
	}
	return s.startDeleteWithTargets(ctx, scanID, domain.DeleteModeSmart.Landing(), targets, createdBy)
}

// startDeleteWithTargets 是删除任务的公共建轨：校验扫描会话 → 落 payload → 建 job → 异步执行。
// mode 此处一律为落地方式（trash/permanent）；选取策略已在上游转为 targets。
func (s *Service) startDeleteWithTargets(ctx context.Context, scanID uuid.UUID, mode domain.DeleteMode, targets []string, createdBy *string) (*domain.SalvageJob, error) {
	rootPath, err := s.scanRootPath(ctx, scanID)
	if err != nil {
		return nil, err
	}

	delPayload := domain.DirDeletePayload{ScanID: scanID, RootPath: rootPath, Mode: mode, Targets: targets}
	payload, err := json.Marshal(deletePayloadWrap{ScavengeDelete: delPayload})
	if err != nil {
		return nil, fmt.Errorf("marshal delete payload: %w", err)
	}
	job, err := s.deps.Jobs.Insert(ctx, domain.SalvageJobInsert{
		Lane:        domain.JobLaneScavenge,
		Kind:        domain.JobKindScavengeDelete,
		TriggeredBy: domain.ScanJobTriggerManual,
		UnitLabel:   domain.DirDeleteUnitLabel,
		CreatedBy:   createdBy,
		Payload:     payload,
	})
	if err != nil {
		return nil, fmt.Errorf("create delete job: %w", err)
	}
	go s.runDelete(context.Background(), job, delPayload)
	return job, nil
}

// scanRootPath 取扫描会话的 root_path（= 删除/迁移白名单边界），并校验其确为目录扫描会话。
func (s *Service) scanRootPath(ctx context.Context, scanID uuid.UUID) (string, error) {
	scan, err := s.deps.Jobs.Get(ctx, scanID)
	if err != nil {
		return "", fmt.Errorf("load scan session: %w", err)
	}
	if scan.Lane != domain.JobLaneScavenge ||
		(scan.Kind != domain.JobKind(domain.DirScanDepthShallow) && scan.Kind != domain.JobKind(domain.DirScanDepthDeep)) {
		return "", fmt.Errorf("scan %s is not a dir-scan session", scanID)
	}
	var scanWrap payloadWrap
	if err := json.Unmarshal(scan.Payload, &scanWrap); err != nil {
		return "", fmt.Errorf("parse scan payload: %w", err)
	}
	rootPath := scanWrap.Scavenge.RootPath
	if rootPath == "" {
		return "", fmt.Errorf("scan %s has empty root_path", scanID)
	}
	return rootPath, nil
}

// runDelete 执行单次删除任务的完整生命周期。
func (s *Service) runDelete(parent context.Context, job *domain.SalvageJob, p domain.DirDeletePayload) {
	ctx, cancel := context.WithCancel(parent)
	s.trackCancel(job.ID, cancel)
	defer s.untrackCancel(job.ID)
	defer cancel()

	// 条件流转：仅 queued 可进 running；已被暂停/取消的行不得复活（防 pause 竞态覆盖）
	moved, err := s.deps.Jobs.UpdateStateIf(ctx, job.ID,
		[]domain.JobBaseState{domain.BaseStateQueued}, domain.BaseStateRunning, nil, nil)
	if err != nil {
		s.log.Warn("delete → running failed", "job_id", job.ID, "err", err)
		return
	}
	if !moved {
		s.log.Info("delete job no longer queued, skip run", "job_id", job.ID)
		return
	}

	// 构建白名单：扫描结果路径 → 体量（护栏第 1 关 + 删除前体量留底）
	dirs, err := s.deps.Dirs.ListByScan(ctx, p.ScanID)
	if err != nil {
		s.failJob(job.ID, fmt.Sprintf("load scan dirs: %v", err))
		return
	}
	allowed := make(map[string]struct{}, len(dirs))
	sizeByPath := make(map[string]int64, len(dirs))
	for i := range dirs {
		clean := filepath.Clean(dirs[i].Path)
		allowed[clean] = struct{}{}
		sizeByPath[clean] = dirs[i].SizeBytes
	}

	batchID := time.Now().Format("20060102-150405")
	total := int64(len(p.Targets))
	results := make([]domain.DirDeleteResult, 0, len(p.Targets))
	var okCount, failCount int64
	var freedBytes int64

	// 成功删除的路径：任务收尾时同步清扫描快照（回收站/永久删除都已离开原位置）
	removedPaths := make([]string, 0, len(p.Targets))

	for i, target := range p.Targets {
		if ctx.Err() != nil {
			// 被取消：状态已由 Cancel 置 cancelled，记录已删部分后停（已删部分同样清快照）
			s.writeDeleteAudit(job, p, results, okCount, failCount, freedBytes, true)
			s.cleanupScanSnapshot(p.ScanID, removedPaths)
			return
		}
		res := s.deleteOne(p.RootPath, target, p.Mode, batchID, allowed, sizeByPath)
		results = append(results, res)
		if res.Ok {
			okCount++
			freedBytes += res.SizeBytes
			removedPaths = append(removedPaths, res.Path)
		} else {
			failCount++
		}
		s.reportDeleteProgress(ctx, job.ID, int64(i+1), total, res.Path)
	}

	s.writeDeleteAudit(job, p, results, okCount, failCount, freedBytes, false)
	s.cleanupScanSnapshot(p.ScanID, removedPaths)
	s.finalizeDelete(job.ID, total, okCount, failCount)
}

// deleteOne 校验并删除单个目标；任何失败仅落结果，不中断批次。
func (s *Service) deleteOne(root, target string, mode domain.DeleteMode, batchID string, allowed map[string]struct{}, sizeByPath map[string]int64) domain.DirDeleteResult {
	clean, err := validateDeleteTarget(root, target, allowed)
	if err != nil {
		msg := err.Error()
		return domain.DirDeleteResult{Path: target, Ok: false, Error: &msg}
	}
	size := sizeByPath[clean]

	if mode == domain.DeleteModeTrash {
		dest, destErr := trashDestFor(root, batchID, clean)
		if destErr != nil {
			msg := destErr.Error()
			return domain.DirDeleteResult{Path: clean, Ok: false, SizeBytes: size, Error: &msg}
		}
		if mkErr := os.MkdirAll(filepath.Dir(dest), 0o755); mkErr != nil {
			msg := fmt.Sprintf("创建回收站目录失败: %v", mkErr)
			return domain.DirDeleteResult{Path: clean, Ok: false, SizeBytes: size, Error: &msg}
		}
		// 同卷 rename；落点固定在扫描根下的 .salvage_trash，杜绝跨盘退化为复制
		if rnErr := os.Rename(clean, dest); rnErr != nil {
			msg := fmt.Sprintf("移入回收站失败: %v", rnErr)
			return domain.DirDeleteResult{Path: clean, Ok: false, SizeBytes: size, Error: &msg}
		}
		return domain.DirDeleteResult{Path: clean, Ok: true, SizeBytes: size, TrashPath: &dest}
	}

	// permanent：物理删除，不可恢复
	if rmErr := os.RemoveAll(clean); rmErr != nil {
		msg := fmt.Sprintf("永久删除失败: %v", rmErr)
		return domain.DirDeleteResult{Path: clean, Ok: false, SizeBytes: size, Error: &msg}
	}
	return domain.DirDeleteResult{Path: clean, Ok: true, SizeBytes: size}
}

// reportDeleteProgress 写一帧删除进度（直接走 JobsRepo，删除量级小无需节流器）。
func (s *Service) reportDeleteProgress(ctx context.Context, jobID uuid.UUID, done, total int64, current string) {
	percent := int16(0)
	if total > 0 {
		percent = int16(done * 100 / total)
	}
	msg := fmt.Sprintf("已处理 %d/%d 个目录", done, total)
	cur := current
	if err := s.deps.Jobs.UpdateProgress(ctx, jobID, domain.ScanJobProgress{
		UnitsDone:       done,
		UnitsTotal:      &total,
		ProgressPercent: percent,
		ProgressCurrent: &cur,
		ProgressMessage: &msg,
	}); err != nil {
		s.log.Warn("delete progress update failed", "job_id", jobID, "err", err)
	}
}

// finalizeDelete 按成功/失败分布落终态：全成功 done；部分失败 partial；全失败 failed。
func (s *Service) finalizeDelete(jobID uuid.UUID, total, okCount, failCount int64) {
	switch {
	case failCount == 0:
		msg := fmt.Sprintf("删除完成：%d 个目录", okCount)
		s.reportDeleteProgress(context.Background(), jobID, total, total, "")
		if _, err := s.deps.Jobs.UpdateStateIf(context.Background(), jobID,
			[]domain.JobBaseState{domain.BaseStateRunning}, domain.BaseStateDone, nil, &msg); err != nil {
			s.log.Warn("delete → done failed", "job_id", jobID, "err", err)
		}
	case okCount == 0:
		msg := fmt.Sprintf("全部失败：%d 个目录未删除", failCount)
		s.failJob(jobID, msg)
	default:
		reason := fmt.Sprintf("部分完成：成功 %d，失败 %d", okCount, failCount)
		if _, err := s.deps.Jobs.UpdateStateIf(context.Background(), jobID,
			[]domain.JobBaseState{domain.BaseStateRunning}, domain.BaseStatePartial, nil, &reason); err != nil {
			s.log.Warn("delete → partial failed", "job_id", jobID, "err", err)
		}
	}
}

// writeDeleteAudit 把整批删除写一条追责审计（actor + mode + 成功/失败数 + 释放体量 + 明细）。
func (s *Service) writeDeleteAudit(job *domain.SalvageJob, p domain.DirDeletePayload, results []domain.DirDeleteResult, okCount, failCount, freedBytes int64, cancelled bool) {
	if s.deps.Audit == nil {
		return
	}
	actor := ""
	if job.CreatedBy != nil {
		actor = *job.CreatedBy
	}
	s.deps.Audit.LogScavengeDelete(context.Background(), actor, job.ID, p, audit.ScavengeDeleteSummary{
		Mode:       string(p.Mode),
		OkCount:    okCount,
		FailCount:  failCount,
		FreedBytes: freedBytes,
		Cancelled:  cancelled,
		Results:    toAuditResults(results),
	})
}

// toAuditResults 把删除结果压成审计 payload 友好的明细（避免 audit 包反向依赖 domain 细节）。
func toAuditResults(results []domain.DirDeleteResult) []map[string]any {
	out := make([]map[string]any, 0, len(results))
	for _, r := range results {
		item := map[string]any{"path": r.Path, "ok": r.Ok, "size_bytes": r.SizeBytes}
		if r.Error != nil {
			item["error"] = *r.Error
		}
		if r.TrashPath != nil {
			item["trash_path"] = *r.TrashPath
		}
		out = append(out, item)
	}
	return out
}
