// Package repository 承载 salvage_* 表的纯 SQL 持久化层。
//
// 职责: ProjectsRepo 负责 salvage_projects 表的 CRUD / Upsert / 部分字段刷新。
// 场景: 雷达 API、Indexer 扫描刷新、Link 解析器写回。
// 可替换性: 仅依赖 pgx 公共 API，无 ORM；可替换为 sqlc 生成代码。
package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// ErrNotFound 是 Repository 层统一的 "未命中" 哨兵错误。
var ErrNotFound = errors.New("repository: not found")

// 默认分页上限（防止前端漏传 limit 拖垮 DB）
const defaultListLimit int32 = 200

// ProjectsRepo 是 salvage_projects 表的 SQL 入口。
type ProjectsRepo struct {
	pool *pgxpool.Pool
}

// NewProjectsRepo 注入连接池构造仓储。
func NewProjectsRepo(pool *pgxpool.Pool) *ProjectsRepo {
	return &ProjectsRepo{pool: pool}
}

// 完整列字段（保持顺序一致，便于 scan 复用）
const projectColumns = `
	id, path, active_root, display_name,
	size_bytes, file_count, dir_count, size_complete, size_stop_reason, latest_mtime, has_marker,
	live_status, salvage_stage, in_use_signals,
	presence_status, missing_since, missing_streak, soft_deleted_at,
	last_scanned_at, last_action_at, created_at, updated_at
`

// 带表别名 sp 的同序列字段（List 走 JOIN 时用，避免 id 等列与锁表歧义）
const qualifiedProjectColumns = `
	sp.id, sp.path, sp.active_root, sp.display_name,
	sp.size_bytes, sp.file_count, sp.dir_count, sp.size_complete, sp.size_stop_reason, sp.latest_mtime, sp.has_marker,
	sp.live_status, sp.salvage_stage, sp.in_use_signals,
	sp.presence_status, sp.missing_since, sp.missing_streak, sp.soft_deleted_at,
	sp.last_scanned_at, sp.last_action_at, sp.created_at, sp.updated_at
`

// scanProject 将一行扫到 ProjectEntry，集中维护字段顺序。
func scanProject(row pgx.Row) (*domain.ProjectEntry, error) {
	p := &domain.ProjectEntry{}
	err := row.Scan(
		&p.ID, &p.Path, &p.ActiveRoot, &p.DisplayName,
		&p.SizeBytes, &p.FileCount, &p.DirCount, &p.SizeComplete, &p.SizeStopReason, &p.LatestMtime, &p.HasMarker,
		&p.LiveStatus, &p.SalvageStage, &p.InUseSignals,
		&p.PresenceStatus, &p.MissingSince, &p.MissingStreak, &p.SoftDeletedAt,
		&p.LastScannedAt, &p.LastActionAt, &p.CreatedAt, &p.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return p, nil
}

// scanProjectWithLock 在 scanProject 基础上多扫两列手动锁态（List 专用，LEFT JOIN 来源）。
// 无锁时 lockReason 为 NULL → IsLocked=false；有锁时 IsLocked=true。
func scanProjectWithLock(row pgx.Row) (*domain.ProjectEntry, error) {
	p := &domain.ProjectEntry{}
	var manualLockAcquiredAt *time.Time
	err := row.Scan(
		&p.ID, &p.Path, &p.ActiveRoot, &p.DisplayName,
		&p.SizeBytes, &p.FileCount, &p.DirCount, &p.SizeComplete, &p.SizeStopReason, &p.LatestMtime, &p.HasMarker,
		&p.LiveStatus, &p.SalvageStage, &p.InUseSignals,
		&p.PresenceStatus, &p.MissingSince, &p.MissingStreak, &p.SoftDeletedAt,
		&p.LastScannedAt, &p.LastActionAt, &p.CreatedAt, &p.UpdatedAt,
		&manualLockAcquiredAt, &p.LockReason,
	)
	if err != nil {
		return nil, err
	}
	// 锁存在性以 manual 锁的 acquired_at 是否命中为准（reason 可为 NULL）
	if manualLockAcquiredAt != nil {
		p.IsLocked = true
	}
	return p, nil
}

// Create 插入一条新项目记录；id / created_at / updated_at 由 DB 默认值生成。
func (r *ProjectsRepo) Create(ctx context.Context, p *domain.ProjectEntry) (uuid.UUID, error) {
	const q = `
		INSERT INTO salvage_projects (
			path, active_root, display_name,
			size_bytes, file_count, dir_count, latest_mtime, has_marker,
			live_status, salvage_stage, in_use_signals
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11,'[]'::jsonb))
		RETURNING id
	`
	var id uuid.UUID
	err := r.pool.QueryRow(ctx, q,
		p.Path, p.ActiveRoot, p.DisplayName,
		p.SizeBytes, p.FileCount, p.DirCount, p.LatestMtime, p.HasMarker,
		p.LiveStatus, p.SalvageStage, p.InUseSignals,
	).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert salvage_project: %w", err)
	}
	return id, nil
}

// GetByID 按主键查询；未命中返回 ErrNotFound。
func (r *ProjectsRepo) GetByID(ctx context.Context, id uuid.UUID) (*domain.ProjectEntry, error) {
	q := `SELECT ` + projectColumns + ` FROM salvage_projects WHERE id=$1`
	row := r.pool.QueryRow(ctx, q, id)
	p, err := scanProject(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get salvage_project by id: %w", err)
	}
	return p, nil
}

// GetByPath 按 path 查询（path UNIQUE）；未命中返回 ErrNotFound。
func (r *ProjectsRepo) GetByPath(ctx context.Context, path string) (*domain.ProjectEntry, error) {
	q := `SELECT ` + projectColumns + ` FROM salvage_projects WHERE path=$1`
	row := r.pool.QueryRow(ctx, q, path)
	p, err := scanProject(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get salvage_project by path: %w", err)
	}
	return p, nil
}

// Upsert 按 path UNIQUE 冲突时更新雷达快照字段；isNew=true 表示新插入。
func (r *ProjectsRepo) Upsert(ctx context.Context, p *domain.ProjectEntry) (uuid.UUID, bool, error) {
	const q = `
		INSERT INTO salvage_projects (
			path, active_root, display_name,
			size_bytes, file_count, dir_count, size_complete, latest_mtime, has_marker,
			live_status, salvage_stage, in_use_signals, last_scanned_at
		) VALUES ($1,$2,$3,$4,$5,$6,true,$7,$8,$9,$10,COALESCE($11,'[]'::jsonb),COALESCE($12, now()))
		ON CONFLICT (path) DO UPDATE SET
			active_root    = EXCLUDED.active_root,
			display_name   = EXCLUDED.display_name,
			size_bytes     = EXCLUDED.size_bytes,
			file_count     = EXCLUDED.file_count,
			dir_count      = EXCLUDED.dir_count,
			size_complete  = true,
			size_stop_reason = NULL,
			latest_mtime   = EXCLUDED.latest_mtime,
			has_marker     = EXCLUDED.has_marker,
			live_status    = EXCLUDED.live_status,
			in_use_signals = EXCLUDED.in_use_signals,
			last_scanned_at = EXCLUDED.last_scanned_at,
			-- 自愈：项目重新被扫到 → 清空缺席痕迹，回到 present
			presence_status = 'present',
			missing_since   = NULL,
			missing_streak  = 0,
			soft_deleted_at = NULL
		RETURNING id, (xmax = 0) AS inserted
	`
	var (
		id       uuid.UUID
		inserted bool
	)
	var lastScanned any
	if !p.LastScannedAt.IsZero() {
		lastScanned = p.LastScannedAt
	}
	err := r.pool.QueryRow(ctx, q,
		p.Path, p.ActiveRoot, p.DisplayName,
		p.SizeBytes, p.FileCount, p.DirCount, p.LatestMtime, p.HasMarker,
		p.LiveStatus, p.SalvageStage, p.InUseSignals, lastScanned,
	).Scan(&id, &inserted)
	if err != nil {
		return uuid.Nil, false, fmt.Errorf("upsert salvage_project: %w", err)
	}
	return id, inserted, nil
}

// UpsertActivityOnly 仅写「活性维度」，绝不覆盖 size/file/dir。
//
// 用于 indexer 体积测量超时：项目存在且活跃，但 size 没量全——保留旧 size_bytes
// （可能是 composition 深扫的精确值，或上轮完整测量值），仅标 size_complete=false，
// 供前端提示「未测全」引导手动深扫。新项目首次就超时则插骨架（size=0、size_complete=false）。
func (r *ProjectsRepo) UpsertActivityOnly(ctx context.Context, p *domain.ProjectEntry) (uuid.UUID, bool, error) {
	const q = `
		INSERT INTO salvage_projects (
			path, active_root, display_name,
			size_bytes, file_count, dir_count, size_complete, size_stop_reason, latest_mtime, has_marker,
			live_status, salvage_stage, in_use_signals, last_scanned_at
		) VALUES ($1,$2,$3,0,0,0,false,$10,$4,$5,$6,$7,COALESCE($8,'[]'::jsonb),COALESCE($9, now()))
		ON CONFLICT (path) DO UPDATE SET
			active_root     = EXCLUDED.active_root,
			display_name    = EXCLUDED.display_name,
			size_complete   = false,
			size_stop_reason = EXCLUDED.size_stop_reason,
			latest_mtime    = EXCLUDED.latest_mtime,
			has_marker      = EXCLUDED.has_marker,
			live_status     = EXCLUDED.live_status,
			in_use_signals  = EXCLUDED.in_use_signals,
			last_scanned_at = EXCLUDED.last_scanned_at,
			-- 自愈：项目重新被扫到 → 清空缺席痕迹（与 Upsert 一致）
			presence_status = 'present',
			missing_since   = NULL,
			missing_streak  = 0,
			soft_deleted_at = NULL
		RETURNING id, (xmax = 0) AS inserted
	`
	var (
		id       uuid.UUID
		inserted bool
	)
	var lastScanned any
	if !p.LastScannedAt.IsZero() {
		lastScanned = p.LastScannedAt
	}
	err := r.pool.QueryRow(ctx, q,
		p.Path, p.ActiveRoot, p.DisplayName,
		p.LatestMtime, p.HasMarker,
		p.LiveStatus, p.SalvageStage, p.InUseSignals, lastScanned,
		p.SizeStopReason,
	).Scan(&id, &inserted)
	if err != nil {
		return uuid.Nil, false, fmt.Errorf("upsert activity-only salvage_project: %w", err)
	}
	return id, inserted, nil
}

// MarkMissing 推进本轮"缺席"项目的存在性状态（present → missing → soft_deleted）。
//
// 缺席判定：last_scanned_at 早于本轮开始时间（本轮没刷新到）且 active_root 属于本轮
// 成功扫描的根集合（scannedRoots）——后者是关键护栏：NAS 掉线的根不在集合内，
// 其下项目绝不会被误标 missing。
// 绝不删行：只 missing_streak+1、首次缺席记 missing_since；达 graceScans 次
// 或 missing_since 超 graceWindow 才升 soft_deleted。
// 返回本轮"新升级为 soft_deleted"的项目 id（供审计；已是 soft_deleted 的不会重复触发）。
func (r *ProjectsRepo) MarkMissing(
	ctx context.Context,
	scanStartedAt time.Time,
	scannedRoots []string,
	graceScans int,
	graceWindow time.Duration,
) ([]uuid.UUID, error) {
	if len(scannedRoots) == 0 {
		return nil, nil
	}
	// $1 本轮开始时间  $2 本轮成功扫描的根  $3 连续缺席阈值  $4 宽限秒数
	const q = `
		UPDATE salvage_projects SET
			missing_streak  = missing_streak + 1,
			missing_since   = COALESCE(missing_since, $1),
			presence_status = CASE
				WHEN (missing_streak + 1) >= $3
				  OR ($1 - COALESCE(missing_since, $1)) >= make_interval(secs => $4)
				THEN 'soft_deleted' ELSE 'missing' END,
			soft_deleted_at = CASE
				WHEN (missing_streak + 1) >= $3
				  OR ($1 - COALESCE(missing_since, $1)) >= make_interval(secs => $4)
				THEN $1 ELSE soft_deleted_at END
		WHERE last_scanned_at < $1
		  AND active_root = ANY($2::text[])
		  AND presence_status <> 'soft_deleted'
		RETURNING id, presence_status
	`
	rows, err := r.pool.Query(ctx, q, scanStartedAt, scannedRoots, graceScans, graceWindow.Seconds())
	if err != nil {
		return nil, fmt.Errorf("mark missing projects: %w", err)
	}
	defer rows.Close()

	var softDeleted []uuid.UUID
	for rows.Next() {
		var (
			id       uuid.UUID
			presence domain.PresenceStatus
		)
		if err := rows.Scan(&id, &presence); err != nil {
			return nil, fmt.Errorf("scan mark missing row: %w", err)
		}
		if presence == domain.PresenceSoftDeleted {
			softDeleted = append(softDeleted, id)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate mark missing rows: %w", err)
	}
	return softDeleted, nil
}

// List 按过滤条件查询；filter.Limit<=0 时取 defaultListLimit。
func (r *ProjectsRepo) List(ctx context.Context, filter domain.ProjectListFilter) ([]*domain.ProjectEntry, error) {
	var (
		conds []string
		args  []any
	)
	if filter.ActiveRoot != nil {
		args = append(args, *filter.ActiveRoot)
		conds = append(conds, fmt.Sprintf("active_root = $%d", len(args)))
	}
	if filter.LiveStatus != nil {
		args = append(args, *filter.LiveStatus)
		conds = append(conds, fmt.Sprintf("live_status = $%d", len(args)))
	}
	if filter.SalvageStage != nil {
		args = append(args, *filter.SalvageStage)
		conds = append(conds, fmt.Sprintf("salvage_stage = $%d", len(args)))
	}

	// 始终过滤掉「非项目名称黑名单」命中的目录（大小写不敏感）
	// 过滤不删：误扫入库的行保留在表里，但列表不显示；移除黑名单即恢复
	conds = append(conds, "lower(display_name) NOT IN (SELECT name_lower FROM salvage_excluded_names WHERE enabled = TRUE)")

	// 默认隐藏软删（已消失）项目；IncludeSoftDeleted=true 时运维可见
	// 同样是"过滤不删"：行仍在表里，列表不显示，自愈后自动回到列表
	if !filter.IncludeSoftDeleted {
		conds = append(conds, "presence_status <> 'soft_deleted'")
	}

	where := ""
	if len(conds) > 0 {
		where = "WHERE " + strings.Join(conds, " AND ")
	}

	limit := filter.Limit
	if limit <= 0 {
		limit = defaultListLimit
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}
	args = append(args, limit, offset)
	limitIdx := len(args) - 1
	offsetIdx := len(args)

	// LEFT JOIN manual 锁：补 is_locked / lock_reason；archive/scavenge 锁不影响这两字段
	q := fmt.Sprintf(`
		SELECT %s, ml.acquired_at, ml.reason
		FROM salvage_projects sp
		LEFT JOIN salvage_project_locks ml
			ON ml.salvage_project_id = sp.id AND ml.lane = 'manual'
		%s
		ORDER BY sp.last_scanned_at DESC
		LIMIT $%d OFFSET $%d
	`, qualifiedProjectColumns, where, limitIdx, offsetIdx)

	rows, err := r.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, fmt.Errorf("list salvage_projects: %w", err)
	}
	defer rows.Close()

	out := make([]*domain.ProjectEntry, 0, 32)
	for rows.Next() {
		p, err := scanProjectWithLock(rows)
		if err != nil {
			return nil, fmt.Errorf("scan salvage_project row: %w", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate salvage_projects: %w", err)
	}
	return out, nil
}

// UpdateSalvageStage 仅刷新项目的 salvage_stage（archive / scavenge 状态机回写用）。
func (r *ProjectsRepo) UpdateSalvageStage(ctx context.Context, id uuid.UUID, stage domain.SalvageStage) error {
	const q = `
		UPDATE salvage_projects
		SET salvage_stage = $2,
		    last_action_at = now()
		WHERE id = $1
	`
	tag, err := r.pool.Exec(ctx, q, id, stage)
	if err != nil {
		return fmt.Errorf("update salvage_stage: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// UpdateComposition 写回一次构成扫描的主表字段：
// 文件类型分布 + 目录树（JSONB）+ 刷新总量 + composition_scanned_at。
// Top N 子目录与 size 曲线分别由 dir_stats / size_history 仓储写。
func (r *ProjectsRepo) UpdateComposition(ctx context.Context, comp *domain.Composition) error {
	if comp == nil {
		return errors.New("composition is nil")
	}
	fileTypesJSON, err := json.Marshal(comp.FileTypes)
	if err != nil {
		return fmt.Errorf("marshal file_types: %w", err)
	}
	treeJSON, err := json.Marshal(comp.Tree)
	if err != nil {
		return fmt.Errorf("marshal dir_tree: %w", err)
	}
	scannedAt := comp.ScannedAt
	if scannedAt.IsZero() {
		scannedAt = time.Now().UTC()
	}

	// Partial（预算/RPC/深度安全阀截断）时扫描值只是下界：
	//   - GREATEST 保护已有的更大值，杜绝残值覆盖上次完整测量（10TB 显示成 600G）
	//   - size_complete=false → 前端出「体积未完整测量」警告
	// 完整扫描则无条件覆盖并标 complete。
	const q = `
		UPDATE salvage_projects SET
			file_type_breakdown    = $2,
			dir_tree               = $3,
			size_bytes             = CASE WHEN $8 THEN GREATEST(size_bytes, $4) ELSE $4 END,
			file_count             = CASE WHEN $8 THEN GREATEST(file_count, $5) ELSE $5 END,
			dir_count              = CASE WHEN $8 THEN GREATEST(dir_count, $6) ELSE $6 END,
			size_complete          = NOT $8,
			size_stop_reason       = CASE WHEN $8 THEN $9 ELSE NULL END,
			composition_scanned_at = $7,
			last_scanned_at        = $7
		WHERE id = $1
	`
	var stopReason *string
	if comp.Partial && comp.StopReason != "" {
		stopReason = &comp.StopReason
	}
	tag, err := r.pool.Exec(ctx, q, comp.SalvageProjectID,
		fileTypesJSON, treeJSON,
		comp.TotalBytes, comp.FileCount, comp.DirCount, scannedAt,
		comp.Partial, stopReason,
	)
	if err != nil {
		return fmt.Errorf("update composition: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// GetComposition 读出主表的构成核心字段（不含 TopDirs / size 曲线，由上层另取聚合）。
// 从未扫描过（composition_scanned_at IS NULL）时返回 ErrNotFound。
func (r *ProjectsRepo) GetComposition(ctx context.Context, id uuid.UUID) (*domain.Composition, error) {
	const q = `
		SELECT file_type_breakdown, dir_tree, size_bytes, file_count, dir_count, composition_scanned_at
		FROM salvage_projects WHERE id = $1
	`
	var (
		fileTypesRaw []byte
		treeRaw      []byte
		comp         = &domain.Composition{SalvageProjectID: id}
		scannedAt    *time.Time
	)
	err := r.pool.QueryRow(ctx, q, id).Scan(
		&fileTypesRaw, &treeRaw, &comp.TotalBytes, &comp.FileCount, &comp.DirCount, &scannedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get composition: %w", err)
	}
	if scannedAt == nil {
		return nil, ErrNotFound // 尚未扫描过构成
	}
	comp.ScannedAt = *scannedAt
	if len(fileTypesRaw) > 0 {
		if err := json.Unmarshal(fileTypesRaw, &comp.FileTypes); err != nil {
			return nil, fmt.Errorf("unmarshal file_types: %w", err)
		}
	}
	if len(treeRaw) > 0 {
		if err := json.Unmarshal(treeRaw, &comp.Tree); err != nil {
			return nil, fmt.Errorf("unmarshal dir_tree: %w", err)
		}
	}
	return comp, nil
}

// UpdateScanSnapshot 写回索引器一轮扫描产出的快照字段。
func (r *ProjectsRepo) UpdateScanSnapshot(ctx context.Context, id uuid.UUID, snap *domain.ScanSnapshot) error {
	if snap == nil {
		return errors.New("scan snapshot is nil")
	}
	const q = `
		UPDATE salvage_projects SET
			size_bytes      = $2,
			file_count      = $3,
			dir_count       = $4,
			latest_mtime    = $5,
			has_marker      = $6,
			live_status     = $7,
			in_use_signals  = COALESCE($8,'[]'::jsonb),
			last_scanned_at = $9
		WHERE id = $1
	`
	lastScanned := snap.LastScannedAt
	if lastScanned.IsZero() {
		return errors.New("last_scanned_at must not be zero")
	}
	tag, err := r.pool.Exec(ctx, q, id,
		snap.SizeBytes, snap.FileCount, snap.DirCount, snap.LatestMtime, snap.HasMarker,
		snap.LiveStatus, snap.InUseSignals, lastScanned,
	)
	if err != nil {
		return fmt.Errorf("update salvage_project scan snapshot: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
