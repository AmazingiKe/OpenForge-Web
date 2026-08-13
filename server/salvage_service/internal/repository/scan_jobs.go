// Package repository — ScanJobsRepo
//
// 职责: 雷达扫描任务的 SQL 入口。物理表已收口到统一 salvage_jobs(lane='scan')，
//       但对外仍以 domain.ScanJob 形态 + 原方法签名暴露（facade），
//       使 Indexer / scanjob.Service / handler 无需感知底层合并。
// 场景: Indexer.RunOnce 全生命周期；HTTP 进度查询直读最新一行；sweep 判活。
// 可替换性: scan lane 私有统计沉于 payload.scan_stats；单例靠 uniq_inflight_scan 部分索引。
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

// ErrScanJobAlreadyRunning 表示已有 inflight 扫描占用单例（命中 uniq_inflight_scan）。
var ErrScanJobAlreadyRunning = errors.New("scan_jobs: another job already running")

// scanJobColumns 从 salvage_jobs 映射回 ScanJob 形态：
// scan lane 私有统计(projects_*/errors)沉在 payload.scan_stats，SELECT 时展开。
const scanJobColumns = `
	id, state, triggered_by, triggered_by_user,
	progress_percent, units_done, units_total, unit_label, progress_current, progress_message,
	started_at, updated_at, finished_at,
	COALESCE((payload->'scan_stats'->>'projects_seen')::int, 0),
	COALESCE((payload->'scan_stats'->>'projects_new')::int, 0),
	COALESCE((payload->'scan_stats'->>'projects_update')::int, 0),
	COALESCE((payload->'scan_stats'->>'errors')::int, 0),
	partial_reason, error_message,
	payload
`

// ScanJobsRepo 是 scan lane 在 salvage_jobs 上的 facade。
type ScanJobsRepo struct {
	pool *pgxpool.Pool
}

// NewScanJobsRepo 注入连接池构造仓储。
func NewScanJobsRepo(pool *pgxpool.Pool) *ScanJobsRepo {
	return &ScanJobsRepo{pool: pool}
}

// scanScanJob 把 pgx.Row 映射为 domain.ScanJob。
func scanScanJob(row pgx.Row) (*domain.ScanJob, error) {
	j := &domain.ScanJob{}
	err := row.Scan(
		&j.ID, &j.State, &j.TriggeredBy, &j.TriggeredByUser,
		&j.ProgressPercent, &j.UnitsDone, &j.UnitsTotal, &j.UnitLabel, &j.ProgressCurrent, &j.ProgressMessage,
		&j.StartedAt, &j.UpdatedAt, &j.FinishedAt,
		&j.ProjectsSeen, &j.ProjectsNew, &j.ProjectsUpdate, &j.Errors, &j.PartialReason, &j.ErrorMessage,
		&j.Payload,
	)
	if err != nil {
		return nil, err
	}
	return j, nil
}

// Insert 插入一条 running 扫描任务；命中 uniq_inflight_scan 即返回 ErrScanJobAlreadyRunning。
func (r *ScanJobsRepo) Insert(
	ctx context.Context,
	trigger domain.ScanJobTrigger,
	user *string,
	payload []byte,
) (*domain.ScanJob, error) {
	if len(payload) == 0 {
		payload = []byte("{}")
	}
	q := fmt.Sprintf(`
		INSERT INTO salvage_jobs (lane, kind, state, triggered_by, triggered_by_user, unit_label, payload)
		VALUES ('scan', 'radar_index', 'running', $1, $2, '%s', $3::jsonb)
		RETURNING %s
	`, domain.ScanJobUnitLabel, scanJobColumns)

	row := r.pool.QueryRow(ctx, q, trigger, user, string(payload))
	job, err := scanScanJob(row)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrScanJobAlreadyRunning
		}
		return nil, fmt.Errorf("insert scan_job: %w", err)
	}
	return job, nil
}

// UpdateProgress 节流后的进度写入；守卫 lane='scan' AND state='running'。
func (r *ScanJobsRepo) UpdateProgress(
	ctx context.Context,
	id uuid.UUID,
	p domain.ScanJobProgress,
) error {
	percent := clampPercent(p.ProgressPercent)
	const q = `
		UPDATE salvage_jobs SET
			units_done       = $2,
			units_total      = $3,
			progress_percent = $4,
			progress_current = $5,
			progress_message = $6
		WHERE id = $1 AND lane = 'scan' AND state = 'running'
	`
	tag, err := r.pool.Exec(ctx, q, id, p.UnitsDone, p.UnitsTotal, percent, p.ProgressCurrent, p.ProgressMessage)
	if err != nil {
		return fmt.Errorf("update scan_job progress: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("update scan_job progress: id=%s not running", id)
	}
	return nil
}

// Heartbeat 仅 touch updated_at；守卫 lane='scan' AND state='running'。
func (r *ScanJobsRepo) Heartbeat(ctx context.Context, id uuid.UUID) error {
	const q = `UPDATE salvage_jobs SET updated_at = now() WHERE id = $1 AND lane = 'scan' AND state = 'running'`
	tag, err := r.pool.Exec(ctx, q, id)
	if err != nil {
		return fmt.Errorf("heartbeat: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("heartbeat: id=%s no longer running", id)
	}
	return nil
}

// Finalize 写终态：state + 统计(沉 payload.scan_stats) + finished_at；errMsg / partialReason 二选一。
// 调用方需保证 state ∈ {done, partial, failed, cancelled}。
func (r *ScanJobsRepo) Finalize(
	ctx context.Context,
	id uuid.UUID,
	state domain.ScanJobState,
	stats domain.ScanJobStats,
	errMsg *string,
	partialReason *string,
) error {
	if state == domain.ScanJobStateRunning || state == domain.ScanJobStateQueued || state == domain.ScanJobStateDead {
		return fmt.Errorf("finalize: illegal target state %q", state)
	}
	percent := int16(100)
	if state == domain.ScanJobStateFailed {
		percent = 0
	}
	const q = `
		UPDATE salvage_jobs SET
			state            = $2,
			progress_percent = $3,
			finished_at      = now(),
			error_message    = $8,
			partial_reason   = $9,
			payload          = payload || jsonb_build_object('scan_stats', jsonb_build_object(
				'projects_seen',   $4::int,
				'projects_new',    $5::int,
				'projects_update', $6::int,
				'errors',          $7::int
			))
		WHERE id = $1 AND lane = 'scan' AND state = 'running'
	`
	tag, err := r.pool.Exec(ctx, q,
		id, state, percent,
		stats.ProjectsSeen, stats.ProjectsNew, stats.ProjectsUpdate, stats.Errors,
		errMsg, partialReason,
	)
	if err != nil {
		return fmt.Errorf("finalize scan_job: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("finalize: id=%s not found", id)
	}
	return nil
}

// GetByID 取单行任务（详情查看用）。
func (r *ScanJobsRepo) GetByID(ctx context.Context, id uuid.UUID) (*domain.ScanJob, error) {
	q := fmt.Sprintf(`SELECT %s FROM salvage_jobs WHERE id = $1 AND lane = 'scan'`, scanJobColumns)
	row := r.pool.QueryRow(ctx, q, id)
	job, err := scanScanJob(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get scan_job: %w", err)
	}
	return job, nil
}

// GetLatest 拿最新一条扫描任务（按 started_at DESC）；空表返回 nil, nil。
func (r *ScanJobsRepo) GetLatest(ctx context.Context) (*domain.ScanJob, error) {
	q := fmt.Sprintf(`
		SELECT %s FROM salvage_jobs
		WHERE lane = 'scan' AND deleted_at IS NULL
		ORDER BY started_at DESC
		LIMIT 1
	`, scanJobColumns)
	row := r.pool.QueryRow(ctx, q)
	job, err := scanScanJob(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get latest scan_job: %w", err)
	}
	return job, nil
}

// GetCurrentRunning 拿当前 queued/running 任务（≤ 1 行，单例锁保证）；无则 nil, nil。
func (r *ScanJobsRepo) GetCurrentRunning(ctx context.Context) (*domain.ScanJob, error) {
	q := fmt.Sprintf(`
		SELECT %s FROM salvage_jobs
		WHERE lane = 'scan' AND state IN ('queued','running') AND deleted_at IS NULL
		LIMIT 1
	`, scanJobColumns)
	row := r.pool.QueryRow(ctx, q)
	job, err := scanScanJob(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get current running scan_job: %w", err)
	}
	return job, nil
}

// List 历史任务列表（按 started_at DESC）。
func (r *ScanJobsRepo) List(ctx context.Context, limit, offset int32) ([]*domain.ScanJob, error) {
	if limit <= 0 {
		limit = 20
	}
	if limit > 200 {
		limit = 200
	}
	q := fmt.Sprintf(`
		SELECT %s FROM salvage_jobs
		WHERE lane = 'scan' AND deleted_at IS NULL
		ORDER BY started_at DESC
		LIMIT $1 OFFSET $2
	`, scanJobColumns)
	rows, err := r.pool.Query(ctx, q, limit, offset)
	if err != nil {
		return nil, fmt.Errorf("list scan_jobs: %w", err)
	}
	defer rows.Close()

	out := make([]*domain.ScanJob, 0, limit)
	for rows.Next() {
		j, scanErr := scanScanJob(rows)
		if scanErr != nil {
			return nil, fmt.Errorf("scan list row: %w", scanErr)
		}
		out = append(out, j)
	}
	return out, nil
}

// SweepDead 把停滞的 running 扫描任务标 dead（scan 无恢复语义）；返回受影响行数。
func (r *ScanJobsRepo) SweepDead(ctx context.Context, threshold time.Duration) (int64, error) {
	if threshold <= 0 {
		return 0, errors.New("sweep_dead: threshold must be > 0")
	}
	const q = `
		UPDATE salvage_jobs SET
			state         = 'dead',
			finished_at   = now(),
			error_message = $2
		WHERE lane = 'scan' AND state = 'running' AND updated_at < now() - $1::interval
	`
	interval := fmt.Sprintf("%d seconds", int(threshold.Seconds()))
	reason := fmt.Sprintf("sweep: no heartbeat for >= %v", threshold)
	tag, err := r.pool.Exec(ctx, q, interval, reason)
	if err != nil {
		return 0, fmt.Errorf("sweep dead scan_jobs: %w", err)
	}
	return tag.RowsAffected(), nil
}

// clampPercent 把 0-100 之外的值钳到边界。
func clampPercent(p int16) int16 {
	if p < 0 {
		return 0
	}
	if p > 100 {
		return 100
	}
	return p
}

// isUniqueViolation 识别 PG 23505 唯一冲突（命中 uniq_inflight_* / uniq_running_scan 等部分索引）。
// 不依赖 pgconn.PgError 类型断言（避免新增 driver import）。
func isUniqueViolation(err error) bool {
	if err == nil {
		return false
	}
	msg := err.Error()
	return strings.Contains(msg, "23505") ||
		strings.Contains(msg, "uniq_inflight") ||
		strings.Contains(msg, "uniq_running_scan")
}
