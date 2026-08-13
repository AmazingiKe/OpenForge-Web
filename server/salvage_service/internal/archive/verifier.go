// Package archive — Verifier
//
// 职责: 对 manifest 中每个 entry，重读 target 文件计算哈希，与 manifest 中的 hash 比对。
// 场景: Orchestrator 状态 verifying 阶段调用；任一不一致即 job 标记 failed。
// 可替换性: 纯文件 IO；可替换为基于校验日志/checksum 文件的离线工具。
package archive

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sync/atomic"

	"github.com/google/uuid"
)

// Verifier 重读 target 重算哈希，校验 manifest。
type Verifier struct {
	hashAlgorithm string
	emitter       ProgressEmitter
}

// NewVerifier 构造 Verifier；emitter 为 nil 时使用 SlogEmitter。
func NewVerifier(hashAlgorithm string, emitter ProgressEmitter) *Verifier {
	if emitter == nil {
		emitter = NewSlogEmitter()
	}
	return &Verifier{
		hashAlgorithm: hashAlgorithm,
		emitter:       emitter,
	}
}

// Verify 顺序校验所有文件；任一失败立即返回错误（避免半正确状态）。
// onProgress 在每个文件校验后回调（nil 安全），用于 DB 进度契约写入。
func (v *Verifier) Verify(ctx context.Context, jobID uuid.UUID, manifest *Manifest, onProgress ProgressFunc) error {
	if manifest == nil {
		return errors.New("manifest is nil")
	}
	jobIDStr := jobID.String()
	totalCount := int64(len(manifest.Files))
	totalBytes := manifest.TotalBytes

	v.emitter.Emit(newEvent(EventVerifyStarted, jobIDStr, map[string]any{
		"total_count": totalCount,
	}))

	var done int64
	var doneBytes int64
	for i := range manifest.Files {
		if err := ctx.Err(); err != nil {
			return fmt.Errorf("verify cancelled: %w", err)
		}
		entry := &manifest.Files[i]
		actual, err := v.hashTargetFile(ctx, manifest.TargetPath, entry.RelPath)
		if err != nil {
			return fmt.Errorf("verify %s: %w", entry.RelPath, err)
		}
		if actual != entry.Hash {
			return fmt.Errorf("hash mismatch on %s: manifest=%s actual=%s", entry.RelPath, entry.Hash, actual)
		}
		current := atomic.AddInt64(&done, 1)
		doneBytes += entry.Size
		v.emitter.Emit(newEvent(EventVerifyProgress, jobIDStr, map[string]any{
			"current_file": entry.RelPath,
			"done_count":   current,
			"total_count":  totalCount,
		}))
		if onProgress != nil {
			onProgress(doneBytes, totalBytes, entry.RelPath)
		}
	}

	v.emitter.Emit(newEvent(EventVerifyDone, jobIDStr, map[string]any{
		"done_count": done,
	}))
	return nil
}

func (v *Verifier) hashTargetFile(ctx context.Context, targetRoot, relPath string) (string, error) {
	full := filepath.Join(targetRoot, filepath.FromSlash(relPath))
	f, err := os.Open(full)
	if err != nil {
		return "", fmt.Errorf("open target: %w", err)
	}
	defer f.Close()

	hasher, err := newHasher(v.hashAlgorithm)
	if err != nil {
		return "", err
	}
	if err := streamCopy(ctx, hasher, f); err != nil && !errors.Is(err, io.EOF) {
		return "", err
	}
	return hex.EncodeToString(hasher.Sum(nil)), nil
}
