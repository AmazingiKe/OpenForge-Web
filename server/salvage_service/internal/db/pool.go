// Package db 提供 PostgreSQL 连接池与 Migration 启动钩子。
//
// 职责: 封装 pgxpool 的创建 / 健康检查 / 关闭；屏蔽底层驱动细节。
// 场景: main.go 启动期注入 Repository 层；测试可注入 mock pool。
// 可替换性: 仅依赖 pgxpool 公共 API，后续可换 sqlx / pgx v6。
package db

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// 连接池参数（禁止散落到调用处）
const (
	poolMaxConns          = 10
	poolMinConns          = 2
	poolMaxConnLifetime   = 30 * time.Minute
	poolHealthCheckPeriod = 1 * time.Minute
	poolConnectTimeout    = 5 * time.Second
)

// NewPool 解析 url，创建并 ping 一次连接池；失败立即返回错误。
func NewPool(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}

	cfg.MaxConns = poolMaxConns
	cfg.MinConns = poolMinConns
	cfg.MaxConnLifetime = poolMaxConnLifetime
	cfg.HealthCheckPeriod = poolHealthCheckPeriod
	cfg.ConnConfig.ConnectTimeout = poolConnectTimeout

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("create pgx pool: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, poolConnectTimeout)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}

	return pool, nil
}
