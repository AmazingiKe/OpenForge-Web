// Package lock 封装项目级互斥锁（lane = archive / scavenge）。
//
// 职责: 提供领域语义 API（AcquireForArchive / AcquireForScavenge），屏蔽 SQL 细节。
// 场景: archive / scavenge 工作流启动期调用；返回 release 闭包让调用方 defer。
// 可替换性: 内部依赖 repository.LocksRepo；可替换为 Redis 分布式锁实现。
package lock

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// 默认 TTL（防止崩溃后死锁；调用方可在 service 层自行续期，本期不做）
const (
	defaultArchiveTTL  = 6 * time.Hour
	defaultScavengeTTL = 2 * time.Hour
)

// ErrAlreadyHeld 表示锁已被其他 owner 持有。
var ErrAlreadyHeld = errors.New("lock: already held")

// ReleaseFunc 是调用方 defer 释放锁的闭包。
type ReleaseFunc func(ctx context.Context) error

// Service 封装 LocksRepo，输出领域 API。
type Service struct {
	repo *repository.LocksRepo
}

// NewService 注入仓储构造服务。
func NewService(repo *repository.LocksRepo) *Service {
	return &Service{repo: repo}
}

// AcquireForArchive 为 archive lane 获取项目级独占；失败返回 ErrAlreadyHeld。
func (s *Service) AcquireForArchive(ctx context.Context, projectID, jobID uuid.UUID, owner string) (ReleaseFunc, error) {
	return s.acquire(ctx, projectID, jobID, owner, domain.LockLaneArchive, defaultArchiveTTL, "")
}

// AcquireForScavenge 为 scavenge lane 获取项目级独占。
func (s *Service) AcquireForScavenge(ctx context.Context, projectID, scanID uuid.UUID, owner string) (ReleaseFunc, error) {
	return s.acquire(ctx, projectID, scanID, owner, domain.LockLaneScavenge, defaultScavengeTTL, "")
}

// AcquireManual 为 manual lane 获取用户手动锁定；不绑 job、ttl=0（永久持有直到手动解锁）。
// 已被持有返回 ErrAlreadyHeld。返回的 release 闭包供调用方按需释放（手动锁通常走 ReleaseManual）。
func (s *Service) AcquireManual(ctx context.Context, projectID uuid.UUID, owner, reason string) (ReleaseFunc, error) {
	return s.acquire(ctx, projectID, uuid.Nil, owner, domain.LockLaneManual, 0, reason)
}

// ReleaseManual 手动解锁（force 语义，不校验 owner）。无锁时幂等返回 nil。
func (s *Service) ReleaseManual(ctx context.Context, projectID uuid.UUID) error {
	n, err := s.repo.ReleaseByProjectLane(ctx, projectID, domain.LockLaneManual)
	if err != nil {
		return fmt.Errorf("release manual lock: %w", err)
	}
	if n > 0 {
		slog.Info("manual lock released", "project_id", projectID)
	}
	return nil
}

// IsManuallyLocked 判断项目是否被用户手动锁定（用于归档等"修改"动作的前置拦截）。
func (s *Service) IsManuallyLocked(ctx context.Context, projectID uuid.UUID) (bool, error) {
	return s.repo.IsLockedByLane(ctx, projectID, domain.LockLaneManual)
}

func (s *Service) acquire(
	ctx context.Context,
	projectID, jobID uuid.UUID,
	owner string,
	lane domain.LockLane,
	ttl time.Duration,
	reason string,
) (ReleaseFunc, error) {
	if owner == "" {
		return nil, errors.New("lock: owner must not be empty")
	}
	ok, lock, err := s.repo.TryAcquire(ctx, projectID, lane, owner, jobID, ttl, reason)
	if err != nil {
		return nil, fmt.Errorf("acquire %s lock: %w", lane, err)
	}
	if !ok {
		return nil, ErrAlreadyHeld
	}

	release := func(ctx context.Context) error {
		if err := s.repo.Release(ctx, lock.ID, owner); err != nil {
			slog.Warn("release lock failed", "lock_id", lock.ID, "lane", lane, "err", err)
			return err
		}
		return nil
	}
	return release, nil
}

// ForceReleaseByJob 按 job 强制释放锁（不校验 owner）。
// 仅崩溃恢复路径使用：ResumePending 标 paused / sweep 判停滞时，持锁进程已死，defer release 永不执行。
func (s *Service) ForceReleaseByJob(ctx context.Context, jobID uuid.UUID) error {
	n, err := s.repo.ReleaseByJob(ctx, jobID)
	if err != nil {
		return fmt.Errorf("force release by job: %w", err)
	}
	if n > 0 {
		slog.Info("orphan lock released", "job_id", jobID, "count", n)
	}
	return nil
}
