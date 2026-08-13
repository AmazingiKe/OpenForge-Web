// Package repository — ArchiveTargetsRepo
//
// 职责: salvage_archive_targets 表 CRUD（含软删 / 默认项切换）。
// 场景: 归档目标根管理 API、创建 archive job 时解析 target_id。
// 可替换性: 纯 SQL。
package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

const archiveTargetColumns = `
	id, path, label, enabled, include_children, is_default, last_seen_at, deleted_at, created_at, updated_at
`

// ArchiveTargetsRepo 是 salvage_archive_targets 的 SQL 入口。
type ArchiveTargetsRepo struct {
	pool *pgxpool.Pool
}

// NewArchiveTargetsRepo 构造仓储。
func NewArchiveTargetsRepo(pool *pgxpool.Pool) *ArchiveTargetsRepo {
	return &ArchiveTargetsRepo{pool: pool}
}

func scanArchiveTarget(row pgx.Row) (*domain.ArchiveTarget, error) {
	t := &domain.ArchiveTarget{}
	err := row.Scan(
		&t.ID, &t.Path, &t.Label, &t.Enabled, &t.IncludeChildren, &t.IsDefault,
		&t.LastSeenAt, &t.DeletedAt, &t.CreatedAt, &t.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return t, nil
}

// Create 新增归档目标；is_default=true 时事务内先清除其他默认项再插入。
func (r *ArchiveTargetsRepo) Create(ctx context.Context, t *domain.ArchiveTarget) (uuid.UUID, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if t.IsDefault {
		if _, err := tx.Exec(ctx, `UPDATE salvage_archive_targets SET is_default = FALSE WHERE is_default = TRUE AND deleted_at IS NULL`); err != nil {
			return uuid.Nil, fmt.Errorf("clear existing default: %w", err)
		}
	}

	const q = `
		INSERT INTO salvage_archive_targets (path, label, enabled, include_children, is_default)
		VALUES ($1, $2, COALESCE($3, TRUE), COALESCE($4, FALSE), COALESCE($5, FALSE))
		RETURNING id
	`
	var id uuid.UUID
	if err := tx.QueryRow(ctx, q, t.Path, t.Label, t.Enabled, t.IncludeChildren, t.IsDefault).Scan(&id); err != nil {
		return uuid.Nil, fmt.Errorf("insert archive_target: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return uuid.Nil, fmt.Errorf("commit: %w", err)
	}
	return id, nil
}

// Get 按主键查询（包含软删）。
func (r *ArchiveTargetsRepo) Get(ctx context.Context, id uuid.UUID) (*domain.ArchiveTarget, error) {
	q := `SELECT ` + archiveTargetColumns + ` FROM salvage_archive_targets WHERE id = $1`
	out, err := scanArchiveTarget(r.pool.QueryRow(ctx, q, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get archive_target: %w", err)
	}
	return out, nil
}

// List 列出未软删的归档目标（按 is_default DESC, created_at ASC）。
// onlyEnabled=true 进一步只返回 enabled=true。
func (r *ArchiveTargetsRepo) List(ctx context.Context, onlyEnabled bool) ([]*domain.ArchiveTarget, error) {
	q := `SELECT ` + archiveTargetColumns + ` FROM salvage_archive_targets WHERE deleted_at IS NULL`
	if onlyEnabled {
		q += ` AND enabled = TRUE`
	}
	q += ` ORDER BY is_default DESC, created_at ASC`
	rows, err := r.pool.Query(ctx, q)
	if err != nil {
		return nil, fmt.Errorf("list archive_targets: %w", err)
	}
	defer rows.Close()
	out := make([]*domain.ArchiveTarget, 0, 4)
	for rows.Next() {
		t, err := scanArchiveTarget(rows)
		if err != nil {
			return nil, fmt.Errorf("scan archive_target: %w", err)
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// GetDefault 返回当前默认归档目标（enabled=true 且 deleted_at is null）。
func (r *ArchiveTargetsRepo) GetDefault(ctx context.Context) (*domain.ArchiveTarget, error) {
	q := `SELECT ` + archiveTargetColumns + `
	      FROM salvage_archive_targets
	      WHERE is_default = TRUE AND enabled = TRUE AND deleted_at IS NULL
	      LIMIT 1`
	out, err := scanArchiveTarget(r.pool.QueryRow(ctx, q))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get default archive_target: %w", err)
	}
	return out, nil
}

// Update 修改 path/label/enabled/include_children/is_default；nil 表示不动。
// is_default=true 时事务内清除其他默认项。
func (r *ArchiveTargetsRepo) Update(ctx context.Context, id uuid.UUID, path *string, label *string, enabled *bool, includeChildren *bool, isDefault *bool) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if isDefault != nil && *isDefault {
		if _, err := tx.Exec(ctx, `UPDATE salvage_archive_targets SET is_default = FALSE WHERE is_default = TRUE AND id <> $1 AND deleted_at IS NULL`, id); err != nil {
			return fmt.Errorf("clear existing default: %w", err)
		}
	}

	const q = `
		UPDATE salvage_archive_targets
		SET path             = COALESCE($2, path),
		    label            = COALESCE($3, label),
		    enabled          = COALESCE($4, enabled),
		    include_children = COALESCE($5, include_children),
		    is_default       = COALESCE($6, is_default)
		WHERE id = $1 AND deleted_at IS NULL
	`
	tag, err := tx.Exec(ctx, q, id, path, label, enabled, includeChildren, isDefault)
	if err != nil {
		return fmt.Errorf("update archive_target: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return tx.Commit(ctx)
}

// SoftDelete 标记 deleted_at；同时强制 enabled=false / is_default=false。
// 注意：已有历史 archive_jobs.target_id 引用仍保留外键完整性（不级联）。
func (r *ArchiveTargetsRepo) SoftDelete(ctx context.Context, id uuid.UUID) error {
	const q = `
		UPDATE salvage_archive_targets
		SET deleted_at = now(), enabled = FALSE, is_default = FALSE
		WHERE id = $1 AND deleted_at IS NULL
	`
	tag, err := r.pool.Exec(ctx, q, id)
	if err != nil {
		return fmt.Errorf("soft delete archive_target: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
