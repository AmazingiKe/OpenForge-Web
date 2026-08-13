// Package dirscan — Align（阶段三：扫描对齐）
//
// 职责: 把「活动项目构成快照」与「归档现状（某次目录扫描结果集）」对比算出缺失子目录集，
//
//	再复用迁移核把活动项目侧的缺失子目录补齐到归档扫描根：
//	建 job(scavenge lane, kind=align) → running → 逐缺失目录 copy 补齐 → done/partial/failed。
//
// 场景: api/dirscan handler 的 POST /dir-scans/{id}/align 触发。
// 数据源: 活动项目已存的构成快照（GetComposition）；快照缺失/过期则返回明确错误提示先扫，不实时重扫。
// 可替换性: 复用 copyTree + 迁移审计；缺失集算法纯函数（computeMissingDirs）。
package dirscan

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// ErrAlignProjectNotEnrolled 表示按 path 反查不到活动项目（未收录）。
var ErrAlignProjectNotEnrolled = errors.New("align: active project not enrolled")

// ErrAlignNoComposition 表示活动项目尚无构成快照（需先扫描）。
var ErrAlignNoComposition = errors.New("align: active project has no composition snapshot, scan first")

// StartAlign 同步建对齐任务，异步执行补齐；返回新建 job。
//
// 入参 scanID 指向归档侧某次目录扫描会话（其 root_path = 归档现状边界 = 补齐落点根）。
// activeProjectPath 反查活动项目；为空则退化用扫描根反查（约定扫描根即项目归档路径时可省略）。
func (s *Service) StartAlign(ctx context.Context, scanID uuid.UUID, activeProjectPath string, createdBy *string) (*domain.SalvageJob, error) {
	if s.deps.Projects == nil {
		return nil, fmt.Errorf("align unavailable: projects repo not wired")
	}

	rootPath, err := s.scanRootPath(ctx, scanID)
	if err != nil {
		return nil, err
	}

	lookupPath := activeProjectPath
	if lookupPath == "" {
		lookupPath = rootPath
	}
	project, err := s.deps.Projects.GetByPath(ctx, lookupPath)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrAlignProjectNotEnrolled
	}
	if err != nil {
		return nil, fmt.Errorf("lookup active project: %w", err)
	}

	comp, err := s.deps.Projects.GetComposition(ctx, project.ID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrAlignNoComposition
	}
	if err != nil {
		return nil, fmt.Errorf("load composition snapshot: %w", err)
	}
	if comp.Tree == nil {
		return nil, ErrAlignNoComposition
	}

	// 归档现状：扫描结果集（按相对扫描根的路径建索引）
	dirs, err := s.deps.Dirs.ListByScan(ctx, scanID)
	if err != nil {
		return nil, fmt.Errorf("load scan dirs: %w", err)
	}
	presentRel := relPathSet(rootPath, dirs)

	// 缺失集 = 快照里有、归档现状缺的目录；源在活动项目侧，落点在归档扫描根侧
	missing := computeMissingDirs(comp.Tree, presentRel)
	if len(missing) == 0 {
		return nil, fmt.Errorf("归档现状与活动项目快照一致，无需对齐")
	}

	sources := make([]domain.DirMigrateSource, 0, len(missing))
	for _, rel := range missing {
		sources = append(sources, domain.DirMigrateSource{Path: filepath.Join(filepath.Clean(project.Path), rel)})
	}

	pid := project.ID
	p := domain.DirMigratePayload{
		ScanID:      scanID,
		RootPath:    rootPath,
		TargetRoot:  rootPath, // 对齐落点 = 归档扫描根
		Kind:        domain.JobKindAlign,
		ProjectID:   &pid,
		ProjectPath: filepath.Clean(project.Path),
		Sources:     sources,
	}
	return s.startAlignJob(ctx, p, createdBy)
}

// startAlignJob 落 payload → 建 job(kind=align) → 异步执行补齐。
func (s *Service) startAlignJob(ctx context.Context, p domain.DirMigratePayload, createdBy *string) (*domain.SalvageJob, error) {
	payload, err := json.Marshal(migratePayloadWrap{ScavengeMigrate: p})
	if err != nil {
		return nil, fmt.Errorf("marshal align payload: %w", err)
	}
	job, err := s.deps.Jobs.Insert(ctx, domain.SalvageJobInsert{
		Lane:        domain.JobLaneScavenge,
		Kind:        domain.JobKindAlign,
		TriggeredBy: domain.ScanJobTriggerManual,
		UnitLabel:   domain.DirMigrateUnitLabel,
		CreatedBy:   createdBy,
		Payload:     payload,
	})
	if err != nil {
		return nil, fmt.Errorf("create align job: %w", err)
	}
	go s.runAlign(context.Background(), job, p)
	return job, nil
}

// runAlign 执行单次对齐任务：逐缺失目录从活动项目侧 copy 补齐到归档落点。
func (s *Service) runAlign(parent context.Context, job *domain.SalvageJob, p domain.DirMigratePayload) {
	ctx, cancel := context.WithCancel(parent)
	s.trackCancel(job.ID, cancel)
	defer s.untrackCancel(job.ID)
	defer cancel()

	if err := s.deps.Jobs.UpdateState(ctx, job.ID, domain.BaseStateRunning, nil, nil); err != nil {
		s.log.Warn("align → running failed", "job_id", job.ID, "err", err)
		return
	}

	total := int64(len(p.Sources))
	results := make([]domain.DirMigrateResult, 0, len(p.Sources))
	var okCount, failCount, movedBytes int64

	for i := range p.Sources {
		if ctx.Err() != nil {
			s.writeMigrateAudit(job, p, results, okCount, failCount, movedBytes, true)
			return
		}
		res := s.alignOne(p.ProjectPath, p.TargetRoot, p.Sources[i])
		results = append(results, res)
		if res.Ok {
			okCount++
			movedBytes += res.SizeBytes
		} else {
			failCount++
		}
		s.reportMigrateProgress(ctx, job.ID, int64(i+1), total, res.Source)
	}

	s.writeMigrateAudit(job, p, results, okCount, failCount, movedBytes, false)
	s.finalizeMigrate(job.ID, total, okCount, failCount)
}

// alignOne 校验并把单个活动项目侧缺失目录复制补齐到归档落点（对齐只补、不删源）。
func (s *Service) alignOne(projectRoot, targetRoot string, src domain.DirMigrateSource) domain.DirMigrateResult {
	clean, dest, err := validateAlignSource(projectRoot, targetRoot, src.Path)
	if err != nil {
		msg := err.Error()
		return domain.DirMigrateResult{Source: src.Path, Ok: false, Error: &msg}
	}
	if mkErr := os.MkdirAll(filepath.Dir(dest), 0o755); mkErr != nil {
		msg := fmt.Sprintf("创建目标父目录失败: %v", mkErr)
		return domain.DirMigrateResult{Source: clean, Dest: dest, Ok: false, Error: &msg}
	}
	// 对齐是「补齐」语义：复制而非搬移，活动项目源保持原样
	if cpErr := copyTree(clean, dest); cpErr != nil {
		msg := fmt.Sprintf("补齐复制失败: %v", cpErr)
		return domain.DirMigrateResult{Source: clean, Dest: dest, Ok: false, CrossVol: true, Error: &msg}
	}
	return domain.DirMigrateResult{Source: clean, Dest: dest, Ok: true, CrossVol: true}
}

// relPathSet 把扫描结果集压成「相对扫描根的相对路径」集合（slash 归一 + 小写归一），供缺失比对。
// 小写归一：Windows/SMB 路径大小写不敏感，归档侧与快照侧大小写可能不同，
// 用精确大小写会把同一目录误判为缺失，故统一小写后比对。
func relPathSet(root string, dirs []domain.DirNode) map[string]struct{} {
	set := make(map[string]struct{}, len(dirs))
	cleanRoot := filepath.Clean(root)
	for i := range dirs {
		rel, err := filepath.Rel(cleanRoot, filepath.Clean(dirs[i].Path))
		if err != nil {
			continue
		}
		if rel == "." {
			continue
		}
		set[strings.ToLower(filepath.ToSlash(rel))] = struct{}{}
	}
	return set
}

// computeMissingDirs 遍历构成快照目录树，收集「归档现状缺失」的目录相对路径。
//
// 不下钻已判缺失的子树: 父目录缺失即整棵子树缺失，只收最高层缺失节点（补齐父即补齐子）。
// 跳过根节点自身（RelPath 为空 / "."）。
func computeMissingDirs(tree *domain.TreeNode, present map[string]struct{}) []string {
	var missing []string
	var walk func(node *domain.TreeNode)
	walk = func(node *domain.TreeNode) {
		for _, child := range node.Children {
			rel := filepath.ToSlash(filepath.Clean(child.RelPath))
			if rel == "." || rel == "" {
				walk(child)
				continue
			}
			// 比对用小写归一（与 present 一致），补齐用原始大小写（保留文件系统真实名）
			if _, ok := present[strings.ToLower(rel)]; ok {
				walk(child) // 本层已存在，继续下钻找更深缺失
				continue
			}
			missing = append(missing, rel) // 本层缺失：整棵子树一并补齐，不再下钻
		}
	}
	walk(tree)
	return missing
}
