// Package repository — ProjectDirStatsRepo
//
// 职责: salvage_project_dir_stats 表读写（Top N 子目录占比快照）。
// 场景: 构成扫描器每次扫完，整体替换某项目的 Top N 子目录行；详情 API 读出展示。
// 可替换性: 纯 pgx；ReplaceForProject 用事务保证「删旧+插新」原子。
package repository

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// ProjectDirStatsRepo 是 salvage_project_dir_stats 表的 SQL 入口。
type ProjectDirStatsRepo struct {
	pool *pgxpool.Pool
}

// NewProjectDirStatsRepo 注入连接池构造仓储。
func NewProjectDirStatsRepo(pool *pgxpool.Pool) *ProjectDirStatsRepo {
	return &ProjectDirStatsRepo{pool: pool}
}

// ReplaceForProject 用一次事务替换某项目的全部 Top N 子目录快照（删旧+插新）。
//
// 这些是「派生统计」，每轮扫描整体刷新；删除旧快照不属于业务数据丢失。
func (r *ProjectDirStatsRepo) ReplaceForProject(ctx context.Context, projectID uuid.UUID, dirs []domain.DirStat) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }() // 已 Commit 时 Rollback 无副作用

	if _, err := tx.Exec(ctx, `DELETE FROM salvage_project_dir_stats WHERE salvage_project_id = $1`, projectID); err != nil {
		return fmt.Errorf("delete old dir_stats: %w", err)
	}

	const ins = `
		INSERT INTO salvage_project_dir_stats
			(salvage_project_id, rel_path, size_bytes, file_count, size_basis_points)
		VALUES ($1,$2,$3,$4,$5)
	`
	for _, d := range dirs {
		if _, err := tx.Exec(ctx, ins, projectID, d.RelPath, d.SizeBytes, d.FileCount, d.SizeBasisPoints); err != nil {
			return fmt.Errorf("insert dir_stat %q: %w", d.RelPath, err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit dir_stats: %w", err)
	}
	return nil
}

// ListByProject 按 size 降序读出某项目的 Top N 子目录快照。
func (r *ProjectDirStatsRepo) ListByProject(ctx context.Context, projectID uuid.UUID) ([]domain.DirStat, error) {
	const q = `
		SELECT rel_path, size_bytes, file_count, size_basis_points
		FROM salvage_project_dir_stats
		WHERE salvage_project_id = $1
		ORDER BY size_bytes DESC
	`
	rows, err := r.pool.Query(ctx, q, projectID)
	if err != nil {
		return nil, fmt.Errorf("query dir_stats: %w", err)
	}
	defer rows.Close()

	out := make([]domain.DirStat, 0, 16)
	for rows.Next() {
		var d domain.DirStat
		if err := rows.Scan(&d.RelPath, &d.SizeBytes, &d.FileCount, &d.SizeBasisPoints); err != nil {
			return nil, fmt.Errorf("scan dir_stat: %w", err)
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil && err != pgx.ErrNoRows {
		return nil, fmt.Errorf("iterate dir_stats: %w", err)
	}
	return out, nil
}
