// Package repository — LocksRepo
//
// 职责: salvage_project_locks 表互斥锁的获取 / 释放 / TTL 清理。
// 场景: archive / scavenge 工作流启动期获取项目级独占；后续按 owner 释放。
// 可替换性: 仅依赖 (project_id, lane) UNIQUE + ON CONFLICT 实现互斥；可替换为 Redis 锁。
package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

const lockColumns = `
	id, salvage_project_id, lane, job_id, owner, reason, acquired_at, expires_at
`

// LocksRepo 是 salvage_project_locks 的 SQL 入口。
type LocksRepo struct {
	pool *pgxpool.Pool
}

// NewLocksRepo 注入连接池构造仓储。
func NewLocksRepo(pool *pgxpool.Pool) *LocksRepo {
	return &LocksRepo{pool: pool}
}

func scanLock(row pgx.Row) (*domain.Lock, error) {
	l := &domain.Lock{}
	err := row.Scan(
		&l.ID, &l.SalvageProjectID, &l.Lane, &l.JobID, &l.Owner, &l.Reason, &l.AcquiredAt, &l.ExpiresAt,
	)
	if err != nil {
		return nil, err
	}
	return l, nil
}

// TryAcquire 尝试获取 (projectID, lane) 锁；UNIQUE 冲突返回 acquired=false 不报错。
// ttl<=0 表示无过期；jobID 为 uuid.Nil 时入库 NULL；reason 为空串时入库 NULL。
func (r *LocksRepo) TryAcquire(
	ctx context.Context,
	projectID uuid.UUID,
	lane domain.LockLane,
	owner string,
	jobID uuid.UUID,
	ttl time.Duration,
	reason string,
) (bool, *domain.Lock, error) {
	var expiresAt any
	if ttl > 0 {
		expiresAt = time.Now().UTC().Add(ttl)
	}
	var jobIDArg any
	if jobID != uuid.Nil {
		jobIDArg = jobID
	}
	var reasonArg any
	if reason != "" {
		reasonArg = reason
	}

	q := fmt.Sprintf(`
		INSERT INTO salvage_project_locks (salvage_project_id, lane, job_id, owner, reason, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (salvage_project_id, lane) DO NOTHING
		RETURNING %s
	`, lockColumns)

	row := r.pool.QueryRow(ctx, q, projectID, lane, jobIDArg, owner, reasonArg, expiresAt)
	lock, err := scanLock(row)
	if errors.Is(err, pgx.ErrNoRows) {
		// 已被持有，不算异常
		return false, nil, nil
	}
	if err != nil {
		return false, nil, fmt.Errorf("acquire lock: %w", err)
	}
	return true, lock, nil
}

// IsLockedByLane 判断项目在指定 lane 是否持有未过期锁（手动锁 expires_at 恒 NULL 故恒计入）。
func (r *LocksRepo) IsLockedByLane(ctx context.Context, projectID uuid.UUID, lane domain.LockLane) (bool, error) {
	const q = `
		SELECT EXISTS(
			SELECT 1 FROM salvage_project_locks
			WHERE salvage_project_id = $1 AND lane = $2
			  AND (expires_at IS NULL OR expires_at > now())
		)
	`
	var exists bool
	if err := r.pool.QueryRow(ctx, q, projectID, string(lane)).Scan(&exists); err != nil {
		return false, fmt.Errorf("check lock by lane: %w", err)
	}
	return exists, nil
}

// Release 按 lockID + owner 双重校验释放，防止误释放。
func (r *LocksRepo) Release(ctx context.Context, lockID uuid.UUID, owner string) error {
	const q = `DELETE FROM salvage_project_locks WHERE id = $1 AND owner = $2`
	tag, err := r.pool.Exec(ctx, q, lockID, owner)
	if err != nil {
		return fmt.Errorf("release lock: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// ReleaseByProjectLane 按 (projectID, lane) 删除锁；force 语义不校验 owner（手动解锁用）。
// 无命中行不报错（幂等：已解锁再解锁视为成功）。
func (r *LocksRepo) ReleaseByProjectLane(ctx context.Context, projectID uuid.UUID, lane domain.LockLane) (int64, error) {
	const q = `DELETE FROM salvage_project_locks WHERE salvage_project_id = $1 AND lane = $2`
	tag, err := r.pool.Exec(ctx, q, projectID, lane)
	if err != nil {
		return 0, fmt.Errorf("release lock by project lane: %w", err)
	}
	return tag.RowsAffected(), nil
}

// ListByProject 列出指定项目当前持有的所有锁（最多 3 条：archive + scavenge + manual）。
func (r *LocksRepo) ListByProject(ctx context.Context, projectID uuid.UUID) ([]*domain.Lock, error) {
	q := fmt.Sprintf(`SELECT %s FROM salvage_project_locks WHERE salvage_project_id = $1`, lockColumns)
	rows, err := r.pool.Query(ctx, q, projectID)
	if err != nil {
		return nil, fmt.Errorf("list locks by project: %w", err)
	}
	defer rows.Close()

	out := make([]*domain.Lock, 0, 2)
	for rows.Next() {
		l, err := scanLock(rows)
		if err != nil {
			return nil, fmt.Errorf("scan lock row: %w", err)
		}
		out = append(out, l)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate locks: %w", err)
	}
	return out, nil
}

// ReleaseByJob 释放某 job/scan 持有的所有锁。
// 场景: 崩溃恢复（ResumePending / sweep）——进程死亡后 defer release 永不执行，锁会悬挂到 TTL。
func (r *LocksRepo) ReleaseByJob(ctx context.Context, jobID uuid.UUID) (int64, error) {
	const q = `DELETE FROM salvage_project_locks WHERE job_id = $1`
	tag, err := r.pool.Exec(ctx, q, jobID)
	if err != nil {
		return 0, fmt.Errorf("release lock by job: %w", err)
	}
	return tag.RowsAffected(), nil
}

// ReleaseExpired 清理已过 TTL 的锁；返回删除数量供运维监控。
func (r *LocksRepo) ReleaseExpired(ctx context.Context) (int64, error) {
	const q = `DELETE FROM salvage_project_locks WHERE expires_at IS NOT NULL AND expires_at < now()`
	tag, err := r.pool.Exec(ctx, q)
	if err != nil {
		return 0, fmt.Errorf("release expired locks: %w", err)
	}
	return tag.RowsAffected(), nil
}
