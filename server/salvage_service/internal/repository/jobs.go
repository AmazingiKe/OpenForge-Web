// Package repository — JobsRepo
//
// 职责: salvage_jobs 单基表的唯一 SQL 入口；四 lane 共用。
//       收敛旧 ScanJobsRepo/ArchiveJobsRepo/ScavengeScansRepo 的能力并集：
//       单例插入 + 节流进度 + 心跳 + 统一状态机流转 + payload 合并 + sweep + 软删。
// 场景: orchestrator / scanner / composition_service / 统一 /jobs handler 共用。
// 可替换性: 实现 scanjob.ProgressStore，复用既有 Throttler / Heartbeat 机制。
package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// ErrJobAlreadyInflight 表示已有 inflight 任务占用单例（命中 uniq_inflight_* 部分唯一索引）
var ErrJobAlreadyInflight = errors.New("salvage_jobs: another job already inflight")

// ErrJobNotTerminal 表示任务未进入终态，禁止软删（必须先 cancel）
var ErrJobNotTerminal = errors.New("salvage_jobs: job not in terminal state, cancel first")

// salvageJobColumns 带 j. 前缀：读路径 LEFT JOIN salvage_projects 带项目展示字段
const salvageJobColumns = `
	j.id, j.lane, j.kind, j.salvage_project_id, j.state, j.phase,
	j.triggered_by, j.triggered_by_user,
	j.progress_percent, j.units_done, j.units_total, j.unit_label, j.progress_current, j.progress_message,
	j.started_at, j.updated_at, j.finished_at,
	j.error_message, j.partial_reason,
	j.payload, j.deleted_at, j.created_by, j.created_at,
	j.cancelled_by, j.cancelled_at, j.paused_by, j.paused_at, j.resumed_by, j.resumed_at,
	p.display_name, p.display_name, p.path
`

const salvageJobFrom = `
	salvage_jobs j
	LEFT JOIN salvage_projects p ON p.id = j.salvage_project_id
`

// JobsRepo 是 salvage_jobs 的 SQL 入口
type JobsRepo struct {
	pool *pgxpool.Pool
}

// NewJobsRepo 注入连接池构造仓储
func NewJobsRepo(pool *pgxpool.Pool) *JobsRepo {
	return &JobsRepo{pool: pool}
}

// scanSalvageJob 把 pgx.Row 映射为 domain.SalvageJob（含 project join 字段）
func scanSalvageJob(row pgx.Row) (*domain.SalvageJob, error) {
	j := &domain.SalvageJob{}
	err := row.Scan(
		&j.ID, &j.Lane, &j.Kind, &j.SalvageProjectID, &j.State, &j.Phase,
		&j.TriggeredBy, &j.TriggeredByUser,
		&j.ProgressPercent, &j.UnitsDone, &j.UnitsTotal, &j.UnitLabel, &j.ProgressCurrent, &j.ProgressMessage,
		&j.StartedAt, &j.UpdatedAt, &j.FinishedAt,
		&j.ErrorMessage, &j.PartialReason,
		&j.Payload, &j.DeletedAt, &j.CreatedBy, &j.CreatedAt,
		&j.CancelledBy, &j.CancelledAt, &j.PausedBy, &j.PausedAt, &j.ResumedBy, &j.ResumedAt,
		&j.ProjectName, &j.ProjectCode, &j.ProjectPath,
	)
	if err != nil {
		return nil, err
	}
	return j, nil
}

// Insert 插入一条 queued 任务；命中单例部分唯一索引即返回 ErrJobAlreadyInflight。
// lane 私有字段需调用方先序列化进 in.Payload。
func (r *JobsRepo) Insert(ctx context.Context, in domain.SalvageJobInsert) (*domain.SalvageJob, error) {
	payload := in.Payload
	if len(payload) == 0 {
		payload = []byte("{}")
	}
	unitLabel := in.UnitLabel
	if unitLabel == "" {
		unitLabel = "items"
	}
	const q = `
		INSERT INTO salvage_jobs (
			lane, kind, salvage_project_id, state,
			triggered_by, triggered_by_user, unit_label, created_by, payload
		) VALUES ($1, $2, $3, 'queued', $4, $5, $6, $7, $8::jsonb)
		RETURNING id
	`
	var id uuid.UUID
	err := r.pool.QueryRow(ctx, q,
		string(in.Lane), string(in.Kind), in.SalvageProjectID,
		string(in.TriggeredBy), in.TriggeredByUser, unitLabel, in.CreatedBy, string(payload),
	).Scan(&id)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrJobAlreadyInflight
		}
		return nil, fmt.Errorf("insert salvage_job: %w", err)
	}
	return r.Get(ctx, id)
}

// Get 按主键查询（含软删行，供详情查看）；未命中返回 ErrNotFound。
func (r *JobsRepo) Get(ctx context.Context, id uuid.UUID) (*domain.SalvageJob, error) {
	q := `SELECT ` + salvageJobColumns + ` FROM ` + salvageJobFrom + ` WHERE j.id = $1`
	j, err := scanSalvageJob(r.pool.QueryRow(ctx, q, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get salvage_job: %w", err)
	}
	return j, nil
}

// UpdateProgress 节流后的进度写入；守卫 state='running'（实现 scanjob.ProgressStore）。
func (r *JobsRepo) UpdateProgress(ctx context.Context, id uuid.UUID, p domain.ScanJobProgress) error {
	percent := clampPercent(p.ProgressPercent)
	const q = `
		UPDATE salvage_jobs SET
			units_done       = $2,
			units_total      = $3,
			progress_percent = $4,
			progress_current = $5,
			progress_message = $6
		WHERE id = $1 AND state = 'running'
	`
	tag, err := r.pool.Exec(ctx, q, id, p.UnitsDone, p.UnitsTotal, percent, p.ProgressCurrent, p.ProgressMessage)
	if err != nil {
		return fmt.Errorf("update salvage_job progress: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("update salvage_job progress: id=%s not running", id)
	}
	return nil
}

// Heartbeat 仅 touch updated_at；守卫 state='running'（实现 scanjob.ProgressStore）。
func (r *JobsRepo) Heartbeat(ctx context.Context, id uuid.UUID) error {
	const q = `UPDATE salvage_jobs SET updated_at = now() WHERE id = $1 AND state = 'running'`
	tag, err := r.pool.Exec(ctx, q, id)
	if err != nil {
		return fmt.Errorf("salvage_job heartbeat: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("salvage_job heartbeat: id=%s no longer running", id)
	}
	return nil
}

// UpdateState 流转统一状态机；phase 直接覆盖（终态传 nil 清工序），errMsg 直接覆盖。
// 时间维度自动补齐：进入终态落 finished_at（仅首次）。started_at 由 INSERT DEFAULT now() 保证。
func (r *JobsRepo) UpdateState(
	ctx context.Context,
	id uuid.UUID,
	state domain.JobBaseState,
	phase *domain.JobPhase,
	errMsg *string,
) error {
	const q = `
		UPDATE salvage_jobs SET
			state         = $2,
			phase         = $3,
			error_message = $4,
			finished_at   = CASE
				WHEN $2 IN ('done','partial','failed','dead','cancelled') AND finished_at IS NULL THEN now()
				ELSE finished_at
			END
		WHERE id = $1
	`
	tag, err := r.pool.Exec(ctx, q, id, string(state), phaseText(phase), errMsg)
	if err != nil {
		return fmt.Errorf("update salvage_job state: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// UpdateStateIf 条件流转：仅当前 state ∈ from 时写入 to；返回是否真的流转。
// 防竞态覆盖（如晚到的 done 不得覆盖 cancelled）。时间维度同 UpdateState。
func (r *JobsRepo) UpdateStateIf(
	ctx context.Context,
	id uuid.UUID,
	from []domain.JobBaseState,
	to domain.JobBaseState,
	phase *domain.JobPhase,
	errMsg *string,
) (bool, error) {
	if len(from) == 0 {
		return false, errors.New("update salvage_job state_if: empty from set")
	}
	fromTexts := make([]string, 0, len(from))
	for _, st := range from {
		fromTexts = append(fromTexts, string(st))
	}
	const q = `
		UPDATE salvage_jobs SET
			state         = $2,
			phase         = $3,
			error_message = $4,
			finished_at   = CASE
				WHEN $2 IN ('done','partial','failed','dead','cancelled') AND finished_at IS NULL THEN now()
				ELSE finished_at
			END
		WHERE id = $1 AND state = ANY($5)
	`
	tag, err := r.pool.Exec(ctx, q, id, string(to), phaseText(phase), errMsg, fromTexts)
	if err != nil {
		return false, fmt.Errorf("update salvage_job state_if: %w", err)
	}
	return tag.RowsAffected() > 0, nil
}

// MergePayload 把 patch 顶层 key 合并进 payload JSONB（不覆盖其他 lane 子键）。
// 替代旧 UpdateStats/MergeStats/UpdateManifestPath/UpdateTargetPath（均变成 payload 子键 patch）。
func (r *JobsRepo) MergePayload(ctx context.Context, id uuid.UUID, patch []byte) error {
	if len(patch) == 0 {
		return errors.New("merge salvage_job payload: empty patch")
	}
	const q = `UPDATE salvage_jobs SET payload = payload || $2::jsonb WHERE id = $1`
	tag, err := r.pool.Exec(ctx, q, id, string(patch))
	if err != nil {
		return fmt.Errorf("merge salvage_job payload: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// SweepStalled 把指定 lane 停滞的 running 任务收尾：scan → dead（终态），其余 lane → paused（可恢复）。
// 返回受影响 job ids（调用方据此清理孤儿锁）；由 main.go sweep loop 周期调用。
func (r *JobsRepo) SweepStalled(ctx context.Context, lane domain.JobLane, threshold time.Duration) ([]uuid.UUID, error) {
	if threshold <= 0 {
		return nil, errors.New("salvage_job sweep: threshold must be > 0")
	}
	target := domain.BaseStatePaused
	if lane == domain.JobLaneScan {
		target = domain.BaseStateDead // scan 短任务无恢复语义，直接判死
	}
	const q = `
		UPDATE salvage_jobs SET
			state         = $3,
			error_message = $4,
			finished_at   = CASE
				WHEN $3 IN ('done','partial','failed','dead','cancelled') AND finished_at IS NULL THEN now()
				ELSE finished_at
			END
		WHERE lane = $2
		  AND state = 'running'
		  AND updated_at < now() - $1::interval
		RETURNING id
	`
	interval := fmt.Sprintf("%d seconds", int(threshold.Seconds()))
	reason := fmt.Sprintf("sweep: no heartbeat for >= %v", threshold)
	rows, err := r.pool.Query(ctx, q, interval, string(lane), string(target), reason)
	if err != nil {
		return nil, fmt.Errorf("sweep stalled salvage_jobs: %w", err)
	}
	defer rows.Close()
	ids := make([]uuid.UUID, 0, 4)
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return ids, fmt.Errorf("scan swept salvage_job id: %w", err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return ids, fmt.Errorf("iterate swept salvage_jobs: %w", err)
	}
	return ids, nil
}

// List 按过滤条件查询，按 started_at DESC 排序；默认排除软删行。
func (r *JobsRepo) List(ctx context.Context, filter domain.SalvageJobListFilter) ([]*domain.SalvageJob, error) {
	var (
		conds []string
		args  []any
	)
	if !filter.IncludeDeleted {
		conds = append(conds, "j.deleted_at IS NULL")
	}
	if filter.Lane != nil {
		args = append(args, string(*filter.Lane))
		conds = append(conds, fmt.Sprintf("j.lane = $%d", len(args)))
	}
	if filter.Kind != nil {
		args = append(args, string(*filter.Kind))
		conds = append(conds, fmt.Sprintf("j.kind = $%d", len(args)))
	}
	if filter.SalvageProjectID != nil {
		args = append(args, *filter.SalvageProjectID)
		conds = append(conds, fmt.Sprintf("j.salvage_project_id = $%d", len(args)))
	}
	if filter.State != nil {
		args = append(args, string(*filter.State))
		conds = append(conds, fmt.Sprintf("j.state = $%d", len(args)))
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

	q := fmt.Sprintf(`
		SELECT %s FROM %s
		%s
		ORDER BY j.started_at DESC
		LIMIT $%d OFFSET $%d
	`, salvageJobColumns, salvageJobFrom, where, limitIdx, offsetIdx)

	rows, err := r.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, fmt.Errorf("list salvage_jobs: %w", err)
	}
	defer rows.Close()

	out := make([]*domain.SalvageJob, 0, 16)
	for rows.Next() {
		j, err := scanSalvageJob(rows)
		if err != nil {
			return nil, fmt.Errorf("scan salvage_job row: %w", err)
		}
		out = append(out, j)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate salvage_jobs: %w", err)
	}
	return out, nil
}

// GetCurrentInflight 取指定 lane (+project) 的当前 inflight 任务；无则返回 nil, nil。
// projectID 为 nil 表示全局行（scan / composition scan-all 伞行）。
func (r *JobsRepo) GetCurrentInflight(ctx context.Context, lane domain.JobLane, projectID *uuid.UUID) (*domain.SalvageJob, error) {
	args := []any{string(lane)}
	projCond := "j.salvage_project_id IS NULL"
	if projectID != nil {
		args = append(args, *projectID)
		projCond = fmt.Sprintf("j.salvage_project_id = $%d", len(args))
	}
	q := fmt.Sprintf(`
		SELECT %s FROM %s
		WHERE j.lane = $1
		  AND %s
		  AND j.state IN ('queued','running','paused')
		  AND j.deleted_at IS NULL
		ORDER BY j.started_at DESC
		LIMIT 1
	`, salvageJobColumns, salvageJobFrom, projCond)
	j, err := scanSalvageJob(r.pool.QueryRow(ctx, q, args...))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get current inflight salvage_job: %w", err)
	}
	return j, nil
}

// GetLatest 取指定 lane (+project) 的最新一条任务（按 started_at DESC）；无则 nil, nil。
func (r *JobsRepo) GetLatest(ctx context.Context, lane domain.JobLane, projectID *uuid.UUID) (*domain.SalvageJob, error) {
	args := []any{string(lane)}
	projCond := ""
	if projectID != nil {
		args = append(args, *projectID)
		projCond = fmt.Sprintf("AND j.salvage_project_id = $%d", len(args))
	}
	q := fmt.Sprintf(`
		SELECT %s FROM %s
		WHERE j.lane = $1
		  %s
		  AND j.deleted_at IS NULL
		ORDER BY j.started_at DESC
		LIMIT 1
	`, salvageJobColumns, salvageJobFrom, projCond)
	j, err := scanSalvageJob(r.pool.QueryRow(ctx, q, args...))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get latest salvage_job: %w", err)
	}
	return j, nil
}

// SoftDelete 软删任务；守卫 state ∈ 终态（必须先 cancel）。
// 非终态返回 ErrJobNotTerminal；已删 / 不存在返回 ErrNotFound。
func (r *JobsRepo) SoftDelete(ctx context.Context, id uuid.UUID) error {
	const q = `
		UPDATE salvage_jobs SET deleted_at = now()
		WHERE id = $1 AND deleted_at IS NULL
		  AND state IN ('done','partial','failed','dead','cancelled')
	`
	tag, err := r.pool.Exec(ctx, q, id)
	if err != nil {
		return fmt.Errorf("soft delete salvage_job: %w", err)
	}
	if tag.RowsAffected() == 0 {
		// 区分"不存在/已删"与"未进终态"：再查一次定位原因
		j, getErr := r.Get(ctx, id)
		if getErr != nil {
			return getErr // ErrNotFound 或真实错误
		}
		if j.DeletedAt != nil {
			return ErrNotFound
		}
		return ErrJobNotTerminal
	}
	return nil
}

// HasFreshDeepComposition 判定项目是否存在「新鲜」的深度构成扫描凭证：
// 存在 lane=composition kind=deep state=done 的任务，且完成时间不早于 since（项目 latest_mtime）。
// since 为 nil（项目无 mtime）时任何已完成深扫都算凭证。活动项目删除的护栏第 1 关。
func (r *JobsRepo) HasFreshDeepComposition(ctx context.Context, projectID uuid.UUID, since *time.Time) (bool, error) {
	const q = `
		SELECT EXISTS (
			SELECT 1 FROM salvage_jobs
			WHERE lane = 'composition' AND kind = 'deep' AND state = 'done'
			  AND salvage_project_id = $1
			  AND ($2::timestamptz IS NULL OR finished_at >= $2)
		)
	`
	var exists bool
	if err := r.pool.QueryRow(ctx, q, projectID, since).Scan(&exists); err != nil {
		return false, fmt.Errorf("check fresh deep composition: %w", err)
	}
	return exists, nil
}

// SoftDeleteTerminal 批量软删全部终态任务（历史流水一键清空）。
// 只动终态行——inflight（queued/running/paused）不受影响；返回清掉的行数。
func (r *JobsRepo) SoftDeleteTerminal(ctx context.Context) (int64, error) {
	const q = `
		UPDATE salvage_jobs SET deleted_at = now()
		WHERE deleted_at IS NULL
		  AND state IN ('done','partial','failed','dead','cancelled')
	`
	tag, err := r.pool.Exec(ctx, q)
	if err != nil {
		return 0, fmt.Errorf("soft delete terminal salvage_jobs: %w", err)
	}
	return tag.RowsAffected(), nil
}

// RecordActor 写操作溯源列：按 action 落对应 (by, at) 列对，at 取 now()。
// 与状态流转解耦——状态机走 UpdateState，溯源记录走本方法（职责单一，避免上帝更新）。
func (r *JobsRepo) RecordActor(ctx context.Context, id uuid.UUID, action domain.JobActorAction, actor *string) error {
	var q string
	if action == domain.JobActionCancel {
		q = `UPDATE salvage_jobs SET cancelled_by = $2, cancelled_at = now() WHERE id = $1`
	} else if action == domain.JobActionPause {
		q = `UPDATE salvage_jobs SET paused_by = $2, paused_at = now() WHERE id = $1`
	} else if action == domain.JobActionResume {
		q = `UPDATE salvage_jobs SET resumed_by = $2, resumed_at = now() WHERE id = $1`
	} else {
		return fmt.Errorf("record actor: unknown action %q", action)
	}
	tag, err := r.pool.Exec(ctx, q, id, actor)
	if err != nil {
		return fmt.Errorf("record actor (%s): %w", action, err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// phaseText 把 *JobPhase 转 *string 供 driver 编码（nil 安全）。
func phaseText(phase *domain.JobPhase) *string {
	if phase == nil {
		return nil
	}
	s := string(*phase)
	return &s
}
