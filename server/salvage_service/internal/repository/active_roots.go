// Package repository — ActiveRootsRepo
//
// 职责: salvage_active_roots 表 CRUD + 健康戳更新。
// 场景: Indexer 每轮读启用列表；管理 API 增删改。
// 可替换性: 纯 SQL；表 schema 见 migrations/0002。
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

const activeRootColumns = `id, path, label, enabled, include_children, last_seen_at, created_at, updated_at`

// ActiveRootsRepo 是 salvage_active_roots 的 SQL 入口。
type ActiveRootsRepo struct {
	pool *pgxpool.Pool
}

// NewActiveRootsRepo 构造仓储。
func NewActiveRootsRepo(pool *pgxpool.Pool) *ActiveRootsRepo {
	return &ActiveRootsRepo{pool: pool}
}

func scanActiveRoot(row pgx.Row) (*domain.ActiveRoot, error) {
	r := &domain.ActiveRoot{}
	err := row.Scan(&r.ID, &r.Path, &r.Label, &r.Enabled, &r.IncludeChildren, &r.LastSeenAt, &r.CreatedAt, &r.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return r, nil
}

// Create 新增；path 唯一冲突由 DB 抛错（调用方判 23505）。
func (r *ActiveRootsRepo) Create(ctx context.Context, root *domain.ActiveRoot) (uuid.UUID, error) {
	const q = `
		INSERT INTO salvage_active_roots (path, label, enabled, include_children)
		VALUES ($1, $2, COALESCE($3, TRUE), COALESCE($4, FALSE))
		RETURNING id
	`
	var id uuid.UUID
	err := r.pool.QueryRow(ctx, q, root.Path, root.Label, root.Enabled, root.IncludeChildren).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert active_root: %w", err)
	}
	return id, nil
}

// Get 按主键查询。
func (r *ActiveRootsRepo) Get(ctx context.Context, id uuid.UUID) (*domain.ActiveRoot, error) {
	q := `SELECT ` + activeRootColumns + ` FROM salvage_active_roots WHERE id=$1`
	out, err := scanActiveRoot(r.pool.QueryRow(ctx, q, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get active_root: %w", err)
	}
	return out, nil
}

// List 列出所有 active_roots（按 created_at ASC）。
// onlyEnabled=true 仅返回 enabled=true。
func (r *ActiveRootsRepo) List(ctx context.Context, onlyEnabled bool) ([]*domain.ActiveRoot, error) {
	var q string
	if onlyEnabled {
		q = `SELECT ` + activeRootColumns + ` FROM salvage_active_roots WHERE enabled = TRUE ORDER BY created_at ASC`
	} else {
		q = `SELECT ` + activeRootColumns + ` FROM salvage_active_roots ORDER BY created_at ASC`
	}
	rows, err := r.pool.Query(ctx, q)
	if err != nil {
		return nil, fmt.Errorf("list active_roots: %w", err)
	}
	defer rows.Close()
	out := make([]*domain.ActiveRoot, 0, 4)
	for rows.Next() {
		ar, err := scanActiveRoot(rows)
		if err != nil {
			return nil, fmt.Errorf("scan active_root: %w", err)
		}
		out = append(out, ar)
	}
	return out, rows.Err()
}

// Update 修改 path / label / enabled / include_children；任一指针为 nil 表示不动该字段。
func (r *ActiveRootsRepo) Update(ctx context.Context, id uuid.UUID, path *string, label *string, enabled *bool, includeChildren *bool) error {
	const q = `
		UPDATE salvage_active_roots
		SET path             = COALESCE($2, path),
		    label            = COALESCE($3, label),
		    enabled          = COALESCE($4, enabled),
		    include_children = COALESCE($5, include_children)
		WHERE id = $1
	`
	tag, err := r.pool.Exec(ctx, q, id, path, label, enabled, includeChildren)
	if err != nil {
		return fmt.Errorf("update active_root: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// Delete 物理删除；调用方先确认无关联 salvage_projects.active_root 引用。
func (r *ActiveRootsRepo) Delete(ctx context.Context, id uuid.UUID) error {
	const q = `DELETE FROM salvage_active_roots WHERE id = $1`
	tag, err := r.pool.Exec(ctx, q, id)
	if err != nil {
		return fmt.Errorf("delete active_root: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// TouchLastSeen 更新 last_seen_at（Indexer 扫到即写）。
func (r *ActiveRootsRepo) TouchLastSeen(ctx context.Context, id uuid.UUID, t time.Time) error {
	const q = `UPDATE salvage_active_roots SET last_seen_at = $2 WHERE id = $1`
	_, err := r.pool.Exec(ctx, q, id, t)
	return err
}
