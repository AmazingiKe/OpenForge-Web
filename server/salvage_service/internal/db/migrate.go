// Package db — Migration runner（启动期幂等 apply）。
//
// 职责: 用 golang-migrate Go API 自动 apply migrations 目录下的 SQL。
// 场景: main.go 启动期、pool 就绪后调用；已是最新版本时静默返回。
// 可替换性: 仅依赖 migrate 公共 API；可换 atlas / dbmate。
package db

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"

	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/pgx/v5"
	_ "github.com/golang-migrate/migrate/v4/source/file"
)

// RunMigrations 用 migrate.New 直连数据库 URL 并 apply migrationsDir 下的 SQL。
// 优先复用 pool 同一份 DSN（来自 config），避免 driver 实例间的兼容性陷阱。
// migrationsDir 为空时调用方应已用 config 默认值兜底；已是最新版本时静默返回。
func RunMigrations(ctx context.Context, databaseURL, migrationsDir string) error {
	if migrationsDir == "" {
		return errors.New("migrations dir must not be empty")
	}
	if databaseURL == "" {
		return errors.New("database url must not be empty")
	}

	abs, err := filepath.Abs(migrationsDir)
	if err != nil {
		return fmt.Errorf("resolve migrations dir: %w", err)
	}

	// file:// + 绝对路径，兼容 Windows 盘符
	sourceURL := "file://" + filepath.ToSlash(abs)
	dbURL := toMigratePgxURL(databaseURL)

	m, err := migrate.New(sourceURL, dbURL)
	if err != nil {
		return fmt.Errorf("init migrate instance: %w", err)
	}
	defer func() {
		// migrate.Close 同时关闭 source / database，仅做警告记录
		_, _ = m.Close()
	}()

	if err := m.Up(); err != nil && !errors.Is(err, migrate.ErrNoChange) {
		return fmt.Errorf("apply migrations: %w", err)
	}
	_ = ctx
	return nil
}

// toMigratePgxURL 将 postgresql:// 前缀转换为 migrate 注册的 pgx5:// scheme。
func toMigratePgxURL(url string) string {
	const (
		pgScheme       = "postgresql://"
		pgShortScheme  = "postgres://"
		migrateScheme  = "pgx5://"
	)
	if len(url) >= len(pgScheme) && url[:len(pgScheme)] == pgScheme {
		return migrateScheme + url[len(pgScheme):]
	}
	if len(url) >= len(pgShortScheme) && url[:len(pgShortScheme)] == pgShortScheme {
		return migrateScheme + url[len(pgShortScheme):]
	}
	return url
}
