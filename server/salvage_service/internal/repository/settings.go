// Package repository — SettingsRepo
//
// 职责: 通用 KV 表 salvage_settings 的 Get / Upsert / Delete。
// 场景: 存 primary_active_root_id 等单值设置；未来可承载更多业务开关。
// 可替换性: 纯 SQL。
package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// SettingsRepo 是 salvage_settings 的 SQL 入口。
type SettingsRepo struct {
	pool *pgxpool.Pool
}

// NewSettingsRepo 构造仓储。
func NewSettingsRepo(pool *pgxpool.Pool) *SettingsRepo {
	return &SettingsRepo{pool: pool}
}

// Get 按 key 取值；未命中返回 ErrNotFound。
func (r *SettingsRepo) Get(ctx context.Context, key string) (*domain.Setting, error) {
	const q = `SELECT key, value, description, updated_at, updated_by
               FROM salvage_settings WHERE key = $1`
	s := &domain.Setting{}
	err := r.pool.QueryRow(ctx, q, key).
		Scan(&s.Key, &s.Value, &s.Description, &s.UpdatedAt, &s.UpdatedBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get setting: %w", err)
	}
	return s, nil
}

// List 返回所有设置（按 key 字典序）；供设置页一次性渲染。
func (r *SettingsRepo) List(ctx context.Context) ([]*domain.Setting, error) {
	const q = `SELECT key, value, description, updated_at, updated_by
               FROM salvage_settings ORDER BY key`
	rows, err := r.pool.Query(ctx, q)
	if err != nil {
		return nil, fmt.Errorf("list settings: %w", err)
	}
	defer rows.Close()

	out := make([]*domain.Setting, 0, 16)
	for rows.Next() {
		s := &domain.Setting{}
		if scanErr := rows.Scan(&s.Key, &s.Value, &s.Description, &s.UpdatedAt, &s.UpdatedBy); scanErr != nil {
			return nil, fmt.Errorf("scan setting: %w", scanErr)
		}
		out = append(out, s)
	}
	if rowsErr := rows.Err(); rowsErr != nil {
		return nil, fmt.Errorf("iterate settings: %w", rowsErr)
	}
	return out, nil
}

// Upsert 写入或更新；actor 为空时 updated_by 留空。
//
// 注: schema 已预置默认 key，业务可继续 Upsert 新 key（保持灵活），
//     但前端设置页只渲染白名单内的 key，避免脏数据膨胀。
func (r *SettingsRepo) Upsert(ctx context.Context, key string, value json.RawMessage, actor string) error {
	const q = `
		INSERT INTO salvage_settings (key, value, updated_by)
		VALUES ($1, $2, NULLIF($3, ''))
		ON CONFLICT (key) DO UPDATE
		    SET value = EXCLUDED.value,
		        updated_by = EXCLUDED.updated_by
	`
	_, err := r.pool.Exec(ctx, q, key, value, actor)
	if err != nil {
		return fmt.Errorf("upsert setting: %w", err)
	}
	return nil
}

// Delete 按 key 删除；未命中视为成功（幂等）。
func (r *SettingsRepo) Delete(ctx context.Context, key string) error {
	const q = `DELETE FROM salvage_settings WHERE key = $1`
	_, err := r.pool.Exec(ctx, q, key)
	if err != nil {
		return fmt.Errorf("delete setting: %w", err)
	}
	return nil
}
