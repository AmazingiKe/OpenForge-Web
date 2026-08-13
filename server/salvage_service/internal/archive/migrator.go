// Package archive — Migrator
//
// 职责: 按 manifest 把 source 全树复制到 target，每文件流式哈希后回填 entry.Hash。
// 场景: Orchestrator 状态 migrating 阶段调用；并发 worker pool 跑文件复制。
// 可替换性: 实现纯 io 操作 + sync 原语；可替换为 rsync / robocopy 子进程封装。
package archive

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"
)

// 文件复制 buffer 大小（1MB；不暴露魔法值）
const copyBufferSize = 1 << 20

// migrateStats 是迁移过程聚合统计（用于进度上报）。
type migrateStats struct {
	doneCount int64
	doneBytes int64
}

// ProgressFunc 是字节级进度回调：orchestrator 注入策略（百分比换算 / 节流落库），
// migrator/verifier 只负责机制（在进展点调用）。nil 安全。
type ProgressFunc func(doneBytes, totalBytes int64, currentFile string)

// Migrator 负责按 manifest 复制 + 哈希。
type Migrator struct {
	concurrency   int
	hashAlgorithm string
	emitter       ProgressEmitter
}

// NewMigrator 构造 Migrator；emitter 为 nil 时使用 SlogEmitter。
func NewMigrator(concurrency int, hashAlgorithm string, emitter ProgressEmitter) *Migrator {
	if emitter == nil {
		emitter = NewSlogEmitter()
	}
	if concurrency <= 0 {
		concurrency = defaultPerJobConcurrency
	}
	return &Migrator{
		concurrency:   concurrency,
		hashAlgorithm: hashAlgorithm,
		emitter:       emitter,
	}
}

// Migrate 把 manifest.Files 复制到 target，回填 hash；任意失败立即 abort。
// onProgress 在每个文件完成后回调（nil 安全），用于 DB 进度契约写入。
func (m *Migrator) Migrate(ctx context.Context, jobID uuid.UUID, manifest *Manifest, onProgress ProgressFunc) error {
	if manifest == nil {
		return errors.New("manifest is nil")
	}
	if len(manifest.Files) == 0 {
		// 空目录：建好 target 也算成功
		return os.MkdirAll(manifest.TargetPath, 0o755)
	}

	if err := os.MkdirAll(manifest.TargetPath, 0o755); err != nil {
		return fmt.Errorf("mkdir target root: %w", err)
	}

	jobIDStr := jobID.String()
	totalCount := int64(len(manifest.Files))
	totalBytes := manifest.TotalBytes

	m.emitter.Emit(newEvent(EventMigrateStarted, jobIDStr, map[string]any{
		"total_count": totalCount,
		"total_bytes": totalBytes,
	}))

	// worker pool
	tasks := make(chan int, m.concurrency*2)
	var (
		wg       sync.WaitGroup
		firstErr atomic.Value
		stats    migrateStats
		cancelCtx, cancel = context.WithCancel(ctx)
	)
	defer cancel()

	worker := func() {
		defer wg.Done()
		for idx := range tasks {
			if cancelCtx.Err() != nil {
				return
			}
			entry := &manifest.Files[idx]
			hashHex, err := m.copyAndHash(cancelCtx, manifest.SourcePath, manifest.TargetPath, entry)
			if err != nil {
				if firstErr.Load() == nil {
					firstErr.Store(fmt.Errorf("migrate %s: %w", entry.RelPath, err))
				}
				cancel()
				return
			}
			entry.Hash = hashHex
			doneCount := atomic.AddInt64(&stats.doneCount, 1)
			doneBytes := atomic.AddInt64(&stats.doneBytes, entry.Size)
			m.emitter.Emit(newEvent(EventMigrateProgress, jobIDStr, map[string]any{
				"current_file": entry.RelPath,
				"done_count":   doneCount,
				"total_count":  totalCount,
				"done_bytes":   doneBytes,
				"total_bytes":  totalBytes,
			}))
			if onProgress != nil {
				onProgress(doneBytes, totalBytes, entry.RelPath)
			}
		}
	}

	for i := 0; i < m.concurrency; i++ {
		wg.Add(1)
		go worker()
	}

	for idx := range manifest.Files {
		select {
		case <-cancelCtx.Done():
			break
		case tasks <- idx:
		}
		if cancelCtx.Err() != nil {
			break
		}
	}
	close(tasks)
	wg.Wait()

	if v := firstErr.Load(); v != nil {
		return v.(error)
	}
	if err := ctx.Err(); err != nil {
		return fmt.Errorf("migrate cancelled: %w", err)
	}

	m.emitter.Emit(newEvent(EventMigrateDone, jobIDStr, map[string]any{
		"done_count": stats.doneCount,
		"done_bytes": stats.doneBytes,
	}))
	return nil
}

// copyAndHash 单文件流式复制 + 哈希；目标已存在则覆盖（同 jobID 内幂等）。
func (m *Migrator) copyAndHash(ctx context.Context, srcRoot, dstRoot string, entry *ManifestEntry) (string, error) {
	srcPath := filepath.Join(srcRoot, filepath.FromSlash(entry.RelPath))
	dstPath := filepath.Join(dstRoot, filepath.FromSlash(entry.RelPath))

	if err := os.MkdirAll(filepath.Dir(dstPath), 0o755); err != nil {
		return "", fmt.Errorf("mkdir parent: %w", err)
	}

	src, err := os.Open(srcPath)
	if err != nil {
		return "", fmt.Errorf("open source: %w", err)
	}
	defer src.Close()

	dst, err := os.Create(dstPath)
	if err != nil {
		return "", fmt.Errorf("create target: %w", err)
	}
	defer dst.Close()

	hasher, err := newHasher(m.hashAlgorithm)
	if err != nil {
		return "", err
	}
	multiWriter := io.MultiWriter(dst, hasher)

	if err := streamCopy(ctx, multiWriter, src); err != nil {
		return "", err
	}
	if err := dst.Sync(); err != nil {
		return "", fmt.Errorf("fsync target: %w", err)
	}
	// 保留源文件 mtime（归档语义）
	_ = os.Chtimes(dstPath, time.Now(), entry.Mtime)
	return hex.EncodeToString(hasher.Sum(nil)), nil
}

// streamCopy 分块复制并在每块前检查 ctx 取消。
func streamCopy(ctx context.Context, dst io.Writer, src io.Reader) error {
	buf := make([]byte, copyBufferSize)
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		n, readErr := src.Read(buf)
		if n > 0 {
			if _, writeErr := dst.Write(buf[:n]); writeErr != nil {
				return fmt.Errorf("write chunk: %w", writeErr)
			}
		}
		if readErr == io.EOF {
			return nil
		}
		if readErr != nil {
			return fmt.Errorf("read chunk: %w", readErr)
		}
	}
}
