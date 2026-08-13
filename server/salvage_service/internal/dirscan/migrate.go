// Package dirscan — Migrate（阶段三：清扫目录迁移编排）
//
// 职责: 把扫描结果集内的目录迁移到目标根，纳入 salvage_jobs 任务体系：
//
//	建 job(scavenge lane, kind=dir_migrate) → running → 逐源护栏校验 +
//	同卷 os.Rename 优先 / 跨卷退化递归 copy → 失败不回滚、记审计 → done/partial/failed。
//
// 场景: api/dirscan handler 的 POST /dir-scans/{id}/migrate 触发；align 复用同一执行核。
// 可替换性: 复用 JobsRepo（会话/状态机/进度）+ ScavengeDirsRepo（结果集白名单）+ guard（护栏）。
package dirscan

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/audit"
	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// migratePayloadWrap 是 salvage_jobs.payload 的 scavenge_migrate 子键包络。
type migratePayloadWrap struct {
	ScavengeMigrate domain.DirMigratePayload `json:"scavenge_migrate"`
}

// StartMigrate 同步建迁移任务，异步执行迁移；返回新建 job。
//
// 入参 scanID 指向一次已完成的扫描会话：其结果集即唯一允许迁移的源路径全集（护栏第 1 关）；
// targetRoot 须为已存在目录（迁入边界）。源选取由调用方给出（前端勾选的目标）。
func (s *Service) StartMigrate(ctx context.Context, scanID uuid.UUID, targetRoot string, sources []string, createdBy *string) (*domain.SalvageJob, error) {
	if targetRoot == "" {
		return nil, fmt.Errorf("target_root is required")
	}
	if len(sources) == 0 {
		return nil, fmt.Errorf("no sources to migrate")
	}
	if err := validateTargetRoot(targetRoot); err != nil {
		return nil, err
	}

	rootPath, err := s.scanRootPath(ctx, scanID)
	if err != nil {
		return nil, err
	}

	// 用扫描结果集体量为每个源留底
	sizeByPath, err := s.sizeIndexForScan(ctx, scanID)
	if err != nil {
		return nil, err
	}
	migSources := make([]domain.DirMigrateSource, 0, len(sources))
	for _, src := range sources {
		clean := filepath.Clean(src)
		migSources = append(migSources, domain.DirMigrateSource{Path: clean, SizeBytes: sizeByPath[clean]})
	}

	p := domain.DirMigratePayload{
		ScanID:     scanID,
		RootPath:   rootPath,
		TargetRoot: filepath.Clean(targetRoot),
		Kind:       domain.JobKindDirMigrate,
		Sources:    migSources,
	}
	return s.startMigrateJob(ctx, p, createdBy)
}

// startMigrateJob 落 payload → 建 job(kind=dir_migrate|align) → 异步执行迁移；migrate / align 公用。
func (s *Service) startMigrateJob(ctx context.Context, p domain.DirMigratePayload, createdBy *string) (*domain.SalvageJob, error) {
	payload, err := json.Marshal(migratePayloadWrap{ScavengeMigrate: p})
	if err != nil {
		return nil, fmt.Errorf("marshal migrate payload: %w", err)
	}
	job, err := s.deps.Jobs.Insert(ctx, domain.SalvageJobInsert{
		Lane:        domain.JobLaneScavenge,
		Kind:        p.Kind,
		TriggeredBy: domain.ScanJobTriggerManual,
		UnitLabel:   domain.DirMigrateUnitLabel,
		CreatedBy:   createdBy,
		Payload:     payload,
	})
	if err != nil {
		return nil, fmt.Errorf("create migrate job: %w", err)
	}
	go s.runMigrate(context.Background(), job, p)
	return job, nil
}

// sizeIndexForScan 把扫描结果集按 clean 路径建「路径 → 体量」索引（迁移留底用）。
func (s *Service) sizeIndexForScan(ctx context.Context, scanID uuid.UUID) (map[string]int64, error) {
	dirs, err := s.deps.Dirs.ListByScan(ctx, scanID)
	if err != nil {
		return nil, fmt.Errorf("load scan dirs: %w", err)
	}
	idx := make(map[string]int64, len(dirs))
	for i := range dirs {
		idx[filepath.Clean(dirs[i].Path)] = dirs[i].SizeBytes
	}
	return idx, nil
}

// runMigrate 执行单次迁移任务的完整生命周期。
func (s *Service) runMigrate(parent context.Context, job *domain.SalvageJob, p domain.DirMigratePayload) {
	ctx, cancel := context.WithCancel(parent)
	s.trackCancel(job.ID, cancel)
	defer s.untrackCancel(job.ID)
	defer cancel()

	// 条件流转：仅 queued 可进 running；已被暂停/取消的行不得复活（防 pause 竞态覆盖）
	moved, err := s.deps.Jobs.UpdateStateIf(ctx, job.ID,
		[]domain.JobBaseState{domain.BaseStateQueued}, domain.BaseStateRunning, nil, nil)
	if err != nil {
		s.log.Warn("migrate → running failed", "job_id", job.ID, "err", err)
		return
	}
	if !moved {
		s.log.Info("migrate job no longer queued, skip run", "job_id", job.ID)
		return
	}

	// 构建源白名单：扫描结果路径集（护栏第 1 关）
	dirs, err := s.deps.Dirs.ListByScan(ctx, p.ScanID)
	if err != nil {
		s.failJob(job.ID, fmt.Sprintf("load scan dirs: %v", err))
		return
	}
	allowed := make(map[string]struct{}, len(dirs))
	for i := range dirs {
		allowed[filepath.Clean(dirs[i].Path)] = struct{}{}
	}

	total := int64(len(p.Sources))
	results := make([]domain.DirMigrateResult, 0, len(p.Sources))
	var okCount, failCount, movedBytes int64
	// 成功迁走的源路径：任务收尾时同步清扫描快照（源已不在本盘）
	movedPaths := make([]string, 0, len(p.Sources))

	for i := range p.Sources {
		if ctx.Err() != nil {
			s.writeMigrateAudit(job, p, results, okCount, failCount, movedBytes, true)
			s.cleanupScanSnapshot(p.ScanID, movedPaths)
			return
		}
		res := s.migrateOne(p.RootPath, p.TargetRoot, p.Sources[i], allowed)
		results = append(results, res)
		if res.Ok {
			okCount++
			movedBytes += res.SizeBytes
			movedPaths = append(movedPaths, res.Source)
		} else {
			failCount++
		}
		s.reportMigrateProgress(ctx, job.ID, int64(i+1), total, res.Source)
	}

	s.writeMigrateAudit(job, p, results, okCount, failCount, movedBytes, false)
	s.cleanupScanSnapshot(p.ScanID, movedPaths)
	s.finalizeMigrate(job.ID, total, okCount, failCount)
}

// migrateOne 校验并迁移单个源目录；任何失败仅落结果，不中断批次、不回滚。
func (s *Service) migrateOne(root, targetRoot string, src domain.DirMigrateSource, allowed map[string]struct{}) domain.DirMigrateResult {
	clean, dest, err := validateMigrateTarget(root, targetRoot, src.Path, allowed)
	if err != nil {
		msg := err.Error()
		return domain.DirMigrateResult{Source: src.Path, Ok: false, SizeBytes: src.SizeBytes, Error: &msg}
	}

	if mkErr := os.MkdirAll(filepath.Dir(dest), 0o755); mkErr != nil {
		msg := fmt.Sprintf("创建目标父目录失败: %v", mkErr)
		return domain.DirMigrateResult{Source: clean, Dest: dest, Ok: false, SizeBytes: src.SizeBytes, Error: &msg}
	}

	// 同卷 rename 优先（零拷贝）；跨卷退化为递归 copy + 删源
	if rnErr := os.Rename(clean, dest); rnErr == nil {
		return domain.DirMigrateResult{Source: clean, Dest: dest, Ok: true, SizeBytes: src.SizeBytes, CrossVol: false}
	}

	if cpErr := copyTree(clean, dest); cpErr != nil {
		msg := fmt.Sprintf("跨卷复制失败: %v", cpErr)
		return domain.DirMigrateResult{Source: clean, Dest: dest, Ok: false, SizeBytes: src.SizeBytes, CrossVol: true, Error: &msg}
	}
	if rmErr := os.RemoveAll(clean); rmErr != nil {
		// 复制已成功但删源失败：标记成功但带告警（数据已在目标，不丢）
		msg := fmt.Sprintf("跨卷复制成功但删除源失败（目标已就位，请手动清理源）: %v", rmErr)
		return domain.DirMigrateResult{Source: clean, Dest: dest, Ok: true, SizeBytes: src.SizeBytes, CrossVol: true, Error: &msg}
	}
	return domain.DirMigrateResult{Source: clean, Dest: dest, Ok: true, SizeBytes: src.SizeBytes, CrossVol: true}
}

// reportMigrateProgress 写一帧迁移进度（直接走 JobsRepo，量级小无需节流器）。
func (s *Service) reportMigrateProgress(ctx context.Context, jobID uuid.UUID, done, total int64, current string) {
	percent := int16(0)
	if total > 0 {
		percent = int16(done * 100 / total)
	}
	msg := fmt.Sprintf("已迁移 %d/%d 个目录", done, total)
	cur := current
	if err := s.deps.Jobs.UpdateProgress(ctx, jobID, domain.ScanJobProgress{
		UnitsDone:       done,
		UnitsTotal:      &total,
		ProgressPercent: percent,
		ProgressCurrent: &cur,
		ProgressMessage: &msg,
	}); err != nil {
		s.log.Warn("migrate progress update failed", "job_id", jobID, "err", err)
	}
}

// finalizeMigrate 按成功/失败分布落终态：全成功 done；部分失败 partial；全失败 failed。
func (s *Service) finalizeMigrate(jobID uuid.UUID, total, okCount, failCount int64) {
	if failCount == 0 {
		msg := fmt.Sprintf("迁移完成：%d 个目录", okCount)
		s.reportMigrateProgress(context.Background(), jobID, total, total, "")
		if _, err := s.deps.Jobs.UpdateStateIf(context.Background(), jobID,
			[]domain.JobBaseState{domain.BaseStateRunning}, domain.BaseStateDone, nil, &msg); err != nil {
			s.log.Warn("migrate → done failed", "job_id", jobID, "err", err)
		}
		return
	}
	if okCount == 0 {
		msg := fmt.Sprintf("全部失败：%d 个目录未迁移", failCount)
		s.failJob(jobID, msg)
		return
	}
	reason := fmt.Sprintf("部分完成：成功 %d，失败 %d", okCount, failCount)
	if _, err := s.deps.Jobs.UpdateStateIf(context.Background(), jobID,
		[]domain.JobBaseState{domain.BaseStateRunning}, domain.BaseStatePartial, nil, &reason); err != nil {
		s.log.Warn("migrate → partial failed", "job_id", jobID, "err", err)
	}
}

// writeMigrateAudit 把整批迁移写一条审计（复用通用 job 审计入口，不新增 audit 方法）。
func (s *Service) writeMigrateAudit(job *domain.SalvageJob, p domain.DirMigratePayload, results []domain.DirMigrateResult, okCount, failCount, movedBytes int64, cancelled bool) {
	if s.deps.Audit == nil {
		return
	}
	actor := ""
	if job.CreatedBy != nil {
		actor = *job.CreatedBy
	}
	detail := make([]map[string]any, 0, len(results))
	for _, r := range results {
		item := map[string]any{"source": r.Source, "dest": r.Dest, "ok": r.Ok, "size_bytes": r.SizeBytes, "cross_vol": r.CrossVol}
		if r.Error != nil {
			item["error"] = *r.Error
		}
		detail = append(detail, item)
	}
	s.deps.Audit.LogScavengeMigrate(context.Background(), actor, job.ID, p, audit.ScavengeMigrateSummary{
		Kind:       string(p.Kind),
		TargetRoot: p.TargetRoot,
		OkCount:    okCount,
		FailCount:  failCount,
		MovedBytes: movedBytes,
		Cancelled:  cancelled,
		Results:    detail,
	})
}

// copyTree 递归复制目录树（跨卷迁移用）；保留文件内容与目录结构，权限取宽松默认。
func copyTree(src, dst string) error {
	info, err := os.Lstat(src)
	if err != nil {
		return err
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return fmt.Errorf("源含软链接，拒绝复制（防穿透）: %s", src)
	}
	if info.IsDir() {
		if mkErr := os.MkdirAll(dst, 0o755); mkErr != nil {
			return mkErr
		}
		entries, readErr := os.ReadDir(src)
		if readErr != nil {
			return readErr
		}
		for _, e := range entries {
			if cpErr := copyTree(filepath.Join(src, e.Name()), filepath.Join(dst, e.Name())); cpErr != nil {
				return cpErr
			}
		}
		return nil
	}
	return copyFile(src, dst)
}

// copyFile 复制单个普通文件。
func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	if _, cpErr := io.Copy(out, in); cpErr != nil {
		out.Close()
		return cpErr
	}
	return out.Close()
}
