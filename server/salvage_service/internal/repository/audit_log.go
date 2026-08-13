// Package repository — AuditLogRepo
//
// 职责: salvage_audit_log 表 append-only 写入入口。
// 场景: archive / scavenge / radar / system 任何关键事件落地审计。
// 可替换性: 当前同步写；后续可替换为 chan + 异步批量。
package repository

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// AuditLogRepo 是 salvage_audit_log 的 SQL 入口（仅 Append，不暴露删除）。
type AuditLogRepo struct {
	pool *pgxpool.Pool
}

// NewAuditLogRepo 注入连接池构造仓储。
func NewAuditLogRepo(pool *pgxpool.Pool) *AuditLogRepo {
	return &AuditLogRepo{pool: pool}
}

// Append 写入一条审计事件；id / occurred_at 由 DB 默认值生成。
func (r *AuditLogRepo) Append(ctx context.Context, e *domain.AuditEvent) error {
	const q = `
		INSERT INTO salvage_audit_log (
			actor, lane, event_type, salvage_project_id, related_id, payload
		) VALUES ($1, $2, $3, $4, $5, COALESCE($6,'{}'::jsonb))
	`
	_, err := r.pool.Exec(ctx, q,
		e.Actor, e.Lane, e.EventType, e.SalvageProjectID, e.RelatedID, e.Payload,
	)
	if err != nil {
		return fmt.Errorf("append audit_log: %w", err)
	}
	return nil
}
