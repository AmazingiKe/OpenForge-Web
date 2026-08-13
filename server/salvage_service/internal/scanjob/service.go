// Package scanjob — Service
//
// 职责: 把"创建任务 → 启心跳 → 节流写进度 → finalize"封装成一个事务边界；
//       同时整合 NAS 文件锁（运维可见层）+ DB 单例锁（事务原子层），双层防御。
// 场景: Indexer.RunOnce 通过 Service 完成全生命周期；handler 通过 Service 触发新任务
// 可替换性: Service 自带依赖注入；locker 为 nil 时降级为纯 DB 锁
package scanjob

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/config"
	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/filelock"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// Service 是扫描任务的领域协调器
type Service struct {
	repo     *repository.ScanJobsRepo
	liveness config.JobLivenessConfig
	locker   filelock.Locker // 可选：nil 表示禁用文件锁（仅靠 DB UNIQUE 兜底）
	lockTTL  time.Duration   // 文件锁 TTL（来自 cfg.ScanLockTTLSec）
}

// NewService 注入仓储与判活配置；config 派生量来自 Config.JobLiveness()
//
// locker 可传 nil（开发/测试模式）；生产环境强烈建议注入文件锁以获得运维可见性。
func NewService(repo *repository.ScanJobsRepo, liveness config.JobLivenessConfig, locker filelock.Locker, lockTTL time.Duration) *Service {
	return &Service{
		repo:     repo,
		liveness: liveness,
		locker:   locker,
		lockTTL:  lockTTL,
	}
}

// Repo 暴露底层仓储给 handler / sweep 等外层模块只读使用
func (s *Service) Repo() *repository.ScanJobsRepo {
	return s.repo
}

// Liveness 暴露判活配置给 handler 提供给前端
func (s *Service) Liveness() config.JobLivenessConfig {
	return s.liveness
}

// Locker 暴露文件锁实例（供 handler 查询 / 强制释放）；nil 表示未启用
func (s *Service) Locker() filelock.Locker {
	return s.locker
}

// HeartbeatInterval 是心跳周期（暴露给 Indexer 在 RunOnce 中启动心跳协程）
func (s *Service) HeartbeatInterval() time.Duration {
	return s.liveness.HeartbeatInterval
}

// AcquireScanLockOptions 是文件锁层获取扫描锁的参数。
type AcquireScanLockOptions struct {
	Trigger domain.ScanJobTrigger
	Actor   string         // 触发人（API 层透传；空字符串走 "system"）
	Force   bool           // 强制扫描：覆盖已有锁（调用方必须先写审计）
	Payload map[string]any // 业务上下文（active_roots / 触发原因 / IP 等）
}

// AcquireScanLock 仅拿文件锁，不写 DB 任务行；用于 handler 在异步 RunOnce 启动前
// 提前给前端 409 反馈。返回的 metadata 仅用于日志/响应，不强制持有者。
func (s *Service) AcquireScanLock(opts AcquireScanLockOptions) (*filelock.Metadata, error) {
	if s.locker == nil {
		return nil, nil // 未启用文件锁；直接放行（DB UNIQUE 兜底）
	}
	actor := opts.Actor
	if actor == "" {
		actor = "system"
	}
	meta, err := s.locker.Acquire(filelock.ScanLockName, filelock.AcquireOptions{
		OwnerID: filelock.NewLockOwnerID(),
		Owner:   actor,
		TTL:     s.lockTTL,
		Trigger: string(opts.Trigger),
		Payload: opts.Payload,
		Force:   opts.Force,
	})
	if err != nil {
		if errors.Is(err, filelock.ErrLocked) {
			return nil, repository.ErrScanJobAlreadyRunning
		}
		return nil, fmt.Errorf("acquire scan lock: %w", err)
	}
	return meta, nil
}

// ReleaseScanLock 强制释放扫描锁（不校验 owner）；
// 因为锁的 OwnerID 是临时 uuid，不与 job.ID 绑定，统一用 ForceRelease 释放。
// 调用方: Indexer.RunOnce 完成期 + handler 强制释放接口
func (s *Service) ReleaseScanLock() error {
	if s.locker == nil {
		return nil
	}
	if err := s.locker.ForceRelease(filelock.ScanLockName); err != nil {
		if errors.Is(err, filelock.ErrNotHeld) {
			return nil // 锁本就不存在，幂等
		}
		return fmt.Errorf("release scan lock: %w", err)
	}
	return nil
}

// CreateRunning 插入新任务并加单例锁；冲突时返回 ErrScanJobAlreadyRunning + 当前 running 任务
//
// 调用约定: 调用方应在此之前已通过 AcquireScanLock 拿到文件锁；
//          本函数仅负责 DB 层 Insert（UNIQUE 部分索引兜底）。
func (s *Service) CreateRunning(
	ctx context.Context,
	trigger domain.ScanJobTrigger,
	user *string,
	payload []byte,
) (*domain.ScanJob, error) {
	return s.repo.Insert(ctx, trigger, user, payload)
}

// SweepDead 一次性巡检，标记所有"超过 MarkDeadThreshold 没心跳"的 running 任务为 dead
// 由 main.go 启 ticker 周期调用；同时清理 stale 锁文件
func (s *Service) SweepDead(ctx context.Context) (int64, error) {
	n, err := s.repo.SweepDead(ctx, s.liveness.MarkDeadThreshold)
	if err != nil {
		return 0, fmt.Errorf("sweep dead: %w", err)
	}
	// 顺手清理 stale 文件锁（DB 已 mark dead，文件锁可能也已超期）
	if s.locker != nil {
		_, _ = s.locker.SweepStale()
	}
	return n, nil
}

// Throttler 工厂：每次扫描启动期调一次；非并发安全（同 jobID 单 owner）
func (s *Service) NewThrottler(jobID uuid.UUID) *Throttler {
	return NewThrottler(s.repo, jobID, ThrottlerConfig{})
}
