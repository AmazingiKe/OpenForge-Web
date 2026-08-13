// Package radar — TrueNAS FSLister 适配
//
// 职责: 用 TrueNAS WS 客户端实现 FSLister（一次 filesystem.listdir）。
// 场景: 构成扫描器注入；每次扫描建一条独立短连接，扫完即关，避免与监控 collector 抢写。
// 可替换性: 仅依赖 truenas.Client 的 Call；协议升级只改这一层。
package radar

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"

	"github.com/amazing-ike/forge_web/salvage_service/internal/truenas"
)

// ListerFactory 按需创建一个已连接的 FSLister，并返回配套 cleanup（关连接）。
//
// 设计：每次构成扫描调一次 → 得到独立连接；扫完调 cleanup 释放。
// 短连接换取「无需长连接重连逻辑」+「不干扰监控 collector 的长连接」。
type ListerFactory func(ctx context.Context) (lister FSLister, cleanup func() error, err error)

// truenasLister 用一条 WS 连接实现 FSLister。
type truenasLister struct {
	client *truenas.Client
}

// rawFSEntry 对齐 TrueNAS filesystem.listdir 返回字段（仅取需要的）。
type rawFSEntry struct {
	Name string `json:"name"`
	Path string `json:"path"`
	Type string `json:"type"`
	Size int64  `json:"size"`
}

// Listdir 调一次 filesystem.listdir(path, [], {})，解析成 []FSEntry。
func (l *truenasLister) Listdir(ctx context.Context, path string) ([]FSEntry, error) {
	raw, err := l.client.Call(ctx, "filesystem.listdir", []any{path, []any{}, map[string]any{}})
	if err != nil {
		return nil, err
	}
	var rawEntries []rawFSEntry
	if err := json.Unmarshal(raw, &rawEntries); err != nil {
		return nil, fmt.Errorf("decode listdir(%s): %w", path, err)
	}
	out := make([]FSEntry, 0, len(rawEntries))
	for _, e := range rawEntries {
		out = append(out, FSEntry{Name: e.Name, Path: e.Path, Type: e.Type, Size: e.Size})
	}
	return out, nil
}

// NewTrueNASListerFactory 返回一个工厂：每次调用新建并连接一条 WS，产出 FSLister。
func NewTrueNASListerFactory(opts truenas.ClientOptions, logger *slog.Logger) ListerFactory {
	if logger == nil {
		logger = slog.Default()
	}
	return func(ctx context.Context) (FSLister, func() error, error) {
		client := truenas.NewClient(truenas.ClientOptions{
			URL:       opts.URL,
			APIKey:    opts.APIKey,
			VerifyTLS: opts.VerifyTLS,
			Logger:    logger,
		})
		if err := client.Connect(ctx); err != nil {
			return nil, nil, fmt.Errorf("truenas connect for composition scan: %w", err)
		}
		return &truenasLister{client: client}, client.Close, nil
	}
}
