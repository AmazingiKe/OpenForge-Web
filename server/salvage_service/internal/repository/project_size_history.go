// Package repository — ProjectSizeHistoryRepo
//
// 职责: salvage_project_size_history 表读写（项目 size 时间序列）。
// 场景: 构成扫描器每次扫完追加一条；详情 API 读出最近 N 天画曲线。
// 可替换性: 纯 pgx；只追加不更新（时间序列天然 append-only）。
package repository

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// ProjectSizeHistoryRepo 是 salvage_project_size_history 表的 SQL 入口。
type ProjectSizeHistoryRepo struct {
	pool *pgxpool.Pool
}

// NewProjectSizeHistoryRepo 注入连接池构造仓储。
func NewProjectSizeHistoryRepo(pool *pgxpool.Pool) *ProjectSizeHistoryRepo {
	return &ProjectSizeHistoryRepo{pool: pool}
}

// Append 追加一条 size 采样点（captured_at 用 DB now()）。
func (r *ProjectSizeHistoryRepo) Append(ctx context.Context, projectID uuid.UUID, sizeBytes, fileCount int64) error {
	const q = `
		INSERT INTO salvage_project_size_history (salvage_project_id, size_bytes, file_count)
		VALUES ($1,$2,$3)
	`
	if _, err := r.pool.Exec(ctx, q, projectID, sizeBytes, fileCount); err != nil {
		return fmt.Errorf("append size_history: %w", err)
	}
	return nil
}

// ListByProject 读出最近 limit 条采样点（按 captured_at 降序，再翻转为升序便于前端画线）。
func (r *ProjectSizeHistoryRepo) ListByProject(ctx context.Context, projectID uuid.UUID, limit int32) ([]domain.SizeHistoryPoint, error) {
	if limit <= 0 {
		limit = 90 // 默认最多 90 个点
	}
	const q = `
		SELECT size_bytes, file_count, captured_at
		FROM salvage_project_size_history
		WHERE salvage_project_id = $1
		ORDER BY captured_at DESC
		LIMIT $2
	`
	rows, err := r.pool.Query(ctx, q, projectID, limit)
	if err != nil {
		return nil, fmt.Errorf("query size_history: %w", err)
	}
	defer rows.Close()

	desc := make([]domain.SizeHistoryPoint, 0, limit)
	for rows.Next() {
		var p domain.SizeHistoryPoint
		if err := rows.Scan(&p.SizeBytes, &p.FileCount, &p.CapturedAt); err != nil {
			return nil, fmt.Errorf("scan size_history: %w", err)
		}
		desc = append(desc, p)
	}
	if err := rows.Err(); err != nil && err != pgx.ErrNoRows {
		return nil, fmt.Errorf("iterate size_history: %w", err)
	}

	// 翻转为时间升序（前端折线 x 轴从旧到新）
	out := make([]domain.SizeHistoryPoint, len(desc))
	for i, p := range desc {
		out[len(desc)-1-i] = p
	}
	return out, nil
}
