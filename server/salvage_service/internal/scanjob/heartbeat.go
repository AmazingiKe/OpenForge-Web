// Package scanjob — Heartbeat
//
// 职责: 独立 goroutine 周期触发 repo.Heartbeat()，与业务进度更新解耦
// 场景: Indexer.RunOnce 开头启动；defer stop() 结束
// 可替换性: 当前为本地 ticker；可换分布式锁租约（多实例下需要）
package scanjob

import (
	"context"
	"log/slog"
	"time"

	"github.com/google/uuid"
)

// StartHeartbeat 启心跳；返回 stop 闭包，调用方 defer 调用
//
// 注意：interval 应当来自 Config.JobLiveness().HeartbeatInterval，禁止硬编码
func StartHeartbeat(
	ctx context.Context,
	store ProgressStore,
	jobID uuid.UUID,
	interval time.Duration,
) (stop func()) {
	if interval <= 0 {
		// 守护：理论不该发生（config.validate 已拦截），出现即立刻报警并退出
		slog.Error("heartbeat interval must be > 0; not starting", "job_id", jobID)
		return func() {}
	}

	ticker := time.NewTicker(interval)
	done := make(chan struct{})

	go func() {
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-done:
				return
			case <-ticker.C:
				if err := store.Heartbeat(ctx, jobID); err != nil {
					// 不退出：可能是 DB 短暂不可用 / 任务被外部 sweep 标 dead
					// 让 sweep 自然收尾，心跳协程随 ctx / done 退出
					slog.Warn("heartbeat failed", "job_id", jobID, "err", err)
				}
			}
		}
	}()

	return func() {
		select {
		case <-done:
			// 已停过，幂等
		default:
			close(done)
		}
	}
}
