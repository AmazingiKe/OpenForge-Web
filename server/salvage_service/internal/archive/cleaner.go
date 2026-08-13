// Package archive — Cleaner
//
// 职责: archived job 在人工确认后清理 source 目录（os.RemoveAll），更新状态机。
// 场景: 独立 API POST /api/archive/jobs/{id}/delete-source 触发；不进自动流程。
// 可替换性: 实现包级；可替换为回收站语义（rename 到 trash 区）。
package archive

import (
	"context"
	"fmt"
	"os"

	"github.com/google/uuid"
)

// Cleaner 负责删除 source 目录（archived → source_deleted）。
type Cleaner struct {
	emitter ProgressEmitter
}

// NewCleaner 构造 Cleaner；emitter 为 nil 时使用 SlogEmitter。
func NewCleaner(emitter ProgressEmitter) *Cleaner {
	if emitter == nil {
		emitter = NewSlogEmitter()
	}
	return &Cleaner{emitter: emitter}
}

// RemoveSource 执行 os.RemoveAll(sourcePath)，并在前后 emit 事件。
// 调用方需保证：job.status==archived 且已通过人工 confirm_name 校验。
func (c *Cleaner) RemoveSource(ctx context.Context, jobID uuid.UUID, sourcePath string) error {
	if sourcePath == "" {
		return fmt.Errorf("source path is empty")
	}
	jobIDStr := jobID.String()
	c.emitter.Emit(newEvent(EventSourceDeleteStarted, jobIDStr, map[string]any{
		"source_path": sourcePath,
	}))

	// 注意: os.RemoveAll 不支持 ctx 取消；为避免半删状态，本期不强中断
	if err := os.RemoveAll(sourcePath); err != nil {
		return fmt.Errorf("remove source: %w", err)
	}

	c.emitter.Emit(newEvent(EventSourceDeleted, jobIDStr, map[string]any{
		"source_path": sourcePath,
	}))
	return nil
}
