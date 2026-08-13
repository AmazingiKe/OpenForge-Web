// Package probe 提供文件系统/磁盘的运行时探测能力。
//
// 职责: 对给定本地路径做一次健康探测（在线/总量/可用/已用/延迟）。
// 场景: active-roots / archive-targets 的 list 响应实时补字段；不写库。
// 可替换性: Windows / Unix 各自实现 diskUsage；上层只调 Probe。
package probe

import (
	"context"
	"errors"
	"os"
	"time"
)

// DiskInfo 是单次探测结果。所有字段在 offline 场景必须为安全零值。
type DiskInfo struct {
	Online       bool      `json:"online"`
	TotalBytes   int64     `json:"total_bytes"`
	FreeBytes    int64     `json:"free_bytes"`
	UsedBytes    int64     `json:"used_bytes"`
	LatencyMS    int64     `json:"latency_ms"`
	LastProbedAt time.Time `json:"last_probed_at"`
}

// ErrEmptyPath 路径为空时返回；上层应将其视为 offline。
var ErrEmptyPath = errors.New("probe: empty path")

// Probe 对给定路径做一次同步探测。
// fail-soft: 任何错误（不存在/不可读/超时）→ Online=false，其余字段=0，不返回 5xx。
// 返回的 error 仅用于日志/调试目的；调用方应优先使用 DiskInfo.Online 判断。
func Probe(ctx context.Context, path string) (DiskInfo, error) {
	info := DiskInfo{LastProbedAt: time.Now().UTC()}
	if path == "" {
		return info, ErrEmptyPath
	}

	// 探测用独立子 ctx，硬超时 2s
	probeCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()

	start := time.Now()

	// 在 goroutine 中执行 syscall，外部用 ctx 超时兜底
	type result struct {
		online bool
		total  uint64
		free   uint64
		err    error
	}
	ch := make(chan result, 1)
	go func() {
		st, err := os.Stat(path)
		if err != nil || !st.IsDir() {
			ch <- result{online: false, err: err}
			return
		}
		total, free, err := diskUsage(path)
		if err != nil {
			ch <- result{online: false, err: err}
			return
		}
		ch <- result{online: true, total: total, free: free}
	}()

	select {
	case <-probeCtx.Done():
		info.LatencyMS = time.Since(start).Milliseconds()
		return info, probeCtx.Err()
	case r := <-ch:
		info.LatencyMS = time.Since(start).Milliseconds()
		if !r.online {
			return info, r.err
		}
		info.Online = true
		info.TotalBytes = int64(r.total)
		info.FreeBytes = int64(r.free)
		used := int64(r.total) - int64(r.free)
		if used < 0 {
			used = 0
		}
		info.UsedBytes = used
		return info, nil
	}
}
