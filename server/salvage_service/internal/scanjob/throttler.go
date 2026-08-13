// Package scanjob — 扫描任务的进度节流 / 心跳 / Service 包装
//
// 职责: 把 Indexer 的"每发生一次进展"转化为对 DB 的"节流后写入"
// 场景: Indexer.RunOnce 每完成一个项目调 Throttler.Update；终态由 Service.Finalize 强制 flush
// 可替换性: 节流策略当前为 时间+百分比 双门；可替换为令牌桶 / 滑动窗口
package scanjob

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// 节流默认值（与落地计划 §三 对齐）
const (
	defaultMinInterval     = 500 * time.Millisecond
	defaultMinPercentDelta = 1
)

// ThrottlerConfig 控制节流策略；零值用默认
type ThrottlerConfig struct {
	MinInterval     time.Duration // 两次 UPDATE 之间最小间隔
	MinPercentDelta int           // 百分比增量阈值
}

// Throttler 是单次扫描任务专属的进度节流器（非并发安全 → 每个 job 一只）
//
// 设计要点：
//   - 维护 lastWriteAt + lastPercent；任一阈值触达即写一次
//   - Finalize 时必须调 Flush() 强制写最终进度（绕过节流）
//   - DB 写失败仅 slog.Warn，不阻塞业务
type Throttler struct {
	store   ProgressStore
	jobID   uuid.UUID
	cfg     ThrottlerConfig
	mu      sync.Mutex
	last    domain.ScanJobProgress
	lastAt  time.Time
	hasSent bool
}

// NewThrottler 注入进度写入端与 job_id；cfg 零值用默认
func NewThrottler(store ProgressStore, jobID uuid.UUID, cfg ThrottlerConfig) *Throttler {
	if cfg.MinInterval <= 0 {
		cfg.MinInterval = defaultMinInterval
	}
	if cfg.MinPercentDelta <= 0 {
		cfg.MinPercentDelta = defaultMinPercentDelta
	}
	return &Throttler{
		store: store,
		jobID: jobID,
		cfg:   cfg,
	}
}

// Update 提交一帧进度；命中节流即跳过
func (t *Throttler) Update(ctx context.Context, p domain.ScanJobProgress) {
	t.mu.Lock()
	defer t.mu.Unlock()

	now := time.Now()
	if t.hasSent {
		// 时间未到且百分比未涨够 → 跳
		if now.Sub(t.lastAt) < t.cfg.MinInterval &&
			absInt16(p.ProgressPercent-t.last.ProgressPercent) < int16(t.cfg.MinPercentDelta) {
			return
		}
	}
	t.writeLocked(ctx, p, now)
}

// Flush 强制写入最新一帧（终态前调用）
func (t *Throttler) Flush(ctx context.Context, p domain.ScanJobProgress) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.writeLocked(ctx, p, time.Now())
}

func (t *Throttler) writeLocked(ctx context.Context, p domain.ScanJobProgress, at time.Time) {
	if err := t.store.UpdateProgress(ctx, t.jobID, p); err != nil {
		slog.Warn("scanjob throttler update failed", "job_id", t.jobID, "err", err)
		return
	}
	t.last = p
	t.lastAt = at
	t.hasSent = true
}

func absInt16(x int16) int16 {
	if x < 0 {
		return -x
	}
	return x
}
