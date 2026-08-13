// Package repository — ExcludedNamesRepo
//
// 职责: salvage_excluded_names 表读写（非项目名称黑名单）。
// 场景: 配置 API CRUD；indexer 扫描过滤；projects 列表过滤（读 enabled 的 name_lower 集合）。
// 可替换性: 纯 pgx；name_lower 唯一约束保证大小写不敏感去重。
package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// ErrDuplicateExcludedName 表示该名称（大小写不敏感）已在黑名单中。
var ErrDuplicateExcludedName = errors.New("repository: excluded name already exists")

// ExcludedNamesRepo 是 salvage_excluded_names 表的 SQL 入口。
type ExcludedNamesRepo struct {
	pool *pgxpool.Pool
}

// NewExcludedNamesRepo 注入连接池构造仓储。
func NewExcludedNamesRepo(pool *pgxpool.Pool) *ExcludedNamesRepo {
	return &ExcludedNamesRepo{pool: pool}
}

// List 列出黑名单；onlyEnabled=true 时仅返回启用项。
func (r *ExcludedNamesRepo) List(ctx context.Context, onlyEnabled bool) ([]domain.ExcludedName, error) {
	q := `SELECT id, name, reason, enabled, created_at, updated_at FROM salvage_excluded_names`
	if onlyEnabled {
		q += ` WHERE enabled = TRUE`
	}
	q += ` ORDER BY created_at DESC`

	rows, err := r.pool.Query(ctx, q)
	if err != nil {
		return nil, fmt.Errorf("list excluded_names: %w", err)
	}
	defer rows.Close()

	out := make([]domain.ExcludedName, 0, 16)
	for rows.Next() {
		var e domain.ExcludedName
		if err := rows.Scan(&e.ID, &e.Name, &e.Reason, &e.Enabled, &e.CreatedAt, &e.UpdatedAt); err != nil {
			return nil, fmt.Errorf("scan excluded_name: %w", err)
		}
		out = append(out, e)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate excluded_names: %w", err)
	}
	return out, nil
}

// Create 新增一条；name 去空白后小写归一，重复返回 ErrDuplicateExcludedName。
func (r *ExcludedNamesRepo) Create(ctx context.Context, name string, reason *string) (*domain.ExcludedName, error) {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		return nil, errors.New("name must not be empty")
	}
	lower := strings.ToLower(trimmed)

	const q = `
		INSERT INTO salvage_excluded_names (name, name_lower, reason)
		VALUES ($1, $2, $3)
		RETURNING id, name, reason, enabled, created_at, updated_at
	`
	var e domain.ExcludedName
	err := r.pool.QueryRow(ctx, q, trimmed, lower, reason).
		Scan(&e.ID, &e.Name, &e.Reason, &e.Enabled, &e.CreatedAt, &e.UpdatedAt)
	if err != nil {
		// 23505 = unique_violation（name_lower 已存在）
		if strings.Contains(err.Error(), "23505") || strings.Contains(err.Error(), "duplicate key") {
			return nil, ErrDuplicateExcludedName
		}
		return nil, fmt.Errorf("insert excluded_name: %w", err)
	}
	return &e, nil
}

// Delete 按主键删除；未命中返回 ErrNotFound。
func (r *ExcludedNamesRepo) Delete(ctx context.Context, id uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM salvage_excluded_names WHERE id = $1`, id)
	if err != nil {
		return fmt.Errorf("delete excluded_name: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// ListEnabledLower 返回所有启用项的小写名集合（供 indexer / projects 过滤）。
func (r *ExcludedNamesRepo) ListEnabledLower(ctx context.Context) (map[string]struct{}, error) {
	rows, err := r.pool.Query(ctx, `SELECT name_lower FROM salvage_excluded_names WHERE enabled = TRUE`)
	if err != nil {
		return nil, fmt.Errorf("list enabled excluded_names: %w", err)
	}
	defer rows.Close()

	out := make(map[string]struct{}, 32)
	for rows.Next() {
		var n string
		if err := rows.Scan(&n); err != nil {
			return nil, fmt.Errorf("scan excluded name_lower: %w", err)
		}
		out[n] = struct{}{}
	}
	if err := rows.Err(); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("iterate excluded name_lower: %w", err)
	}
	return out, nil
}
