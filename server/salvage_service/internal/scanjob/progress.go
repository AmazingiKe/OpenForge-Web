// Package scanjob — ProgressStore
//
// 职责: 进度写入端的最小抽象；心跳/节流机制与具体仓储解耦（机制 vs 策略分离）
// 场景: ScanJobsRepo / ArchiveJobsRepo / ScavengeScansRepo 三 lane 均实现本接口，
//       共享 StartHeartbeat + Throttler 而无需各养一套
// 可替换性: 接口仅两个方法；新增 lane 只需让其仓储实现本接口
package scanjob

import (
	"context"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// ProgressStore 是进度契约列的写入端抽象
type ProgressStore interface {
	// UpdateProgress 写一帧进度（带 inflight 状态守卫，非 inflight 时静默 0 行）
	UpdateProgress(ctx context.Context, id uuid.UUID, p domain.ScanJobProgress) error
	// Heartbeat 仅 touch updated_at（同样带 inflight 守卫）
	Heartbeat(ctx context.Context, id uuid.UUID) error
}
