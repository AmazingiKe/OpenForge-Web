// Package filelock 实现基于 NAS 文件的运维可见锁。
//
// 职责: 提供「原子获取 / 校验释放 / 强制释放 / 死锁清理」四件套；
//       锁文件内容为 JSON metadata（owner / pid / host / TTL），运维登 NAS 直接 cat 可读。
// 场景: scan 全局锁（同时只跑一个）+ archive 项目级锁（运维可视层）；
//       与 internal/lock（DB 行锁）并存：DB 锁负责事务安全，文件锁负责运维可见性与强制释放。
// 可替换性: 接口 Locker 暴露领域语义；底层可替换为 Redlock / etcd lease 等分布式锁。
package filelock

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
)

// 锁文件后缀（统一标识，便于运维扫描）
const lockFileExt = ".lock.json"

// 哨兵错误（调用方根据语义分流）
var (
	// ErrLocked 表示锁已被占用且未过期；调用方应拒绝操作。
	ErrLocked = errors.New("filelock: already held")
	// ErrNotHeld 表示尝试释放一个不存在的锁。
	ErrNotHeld = errors.New("filelock: not held")
	// ErrOwnerMismatch 表示释放时 owner 校验失败（防止误释放他人的锁）。
	ErrOwnerMismatch = errors.New("filelock: owner mismatch")
	// ErrCorrupted 表示锁文件存在但内容损坏，需人工处理。
	ErrCorrupted = errors.New("filelock: corrupted metadata")
)

// Metadata 是写入锁文件的 JSON 结构。
//
// 职责: 把"谁在持有这把锁、何时过期、为什么持有"序列化到磁盘，提供运维侧的可观测性。
// 场景: Acquire 时写入；Inspect 读出；运维 cat 直接看。
// 可替换性: 字段对前端 / 审计开放，新增字段后向兼容。
type Metadata struct {
	LockName  string         `json:"lock_name"`           // 锁名（业务侧标识，如 "scan" / "archive:<project_id>"）
	OwnerID   string         `json:"owner_id"`            // 持有者 ID（如 job_id / scan_id）
	Owner     string         `json:"owner"`               // 持有者描述（user@host 或 "system:indexer"）
	Host      string         `json:"host"`                // 运行该锁进程的主机名
	PID       int            `json:"pid"`                 // 进程 PID
	Trigger   string         `json:"trigger,omitempty"`   // 触发来源（manual/auto_loop/cron/force）
	AcquiredAt time.Time     `json:"acquired_at"`         // 获取时间
	ExpiresAt time.Time      `json:"expires_at"`          // TTL 截止；早于 now 视为 stale
	Payload   map[string]any `json:"payload,omitempty"`   // 业务侧自定义信息（active_roots / project_path / target 等）
}

// IsStale 表示锁是否已超出 TTL（持有者很可能已崩溃）。
func (m *Metadata) IsStale(now time.Time) bool {
	return now.After(m.ExpiresAt)
}

// AcquireOptions 是获取锁的参数。
//
// 职责: 集中收口 Acquire 入参，避免参数列表爆炸。
// 场景: 调用方填充后传给 Locker.Acquire。
type AcquireOptions struct {
	OwnerID string         // 业务侧 ID（job_id / scan_id 等）
	Owner   string         // 持有者描述
	TTL     time.Duration  // 有效期
	Trigger string         // 触发来源
	Payload map[string]any // 业务自定义信息
	Force   bool           // 强制覆盖（删除已存在的锁，需调用方先做审计记录）
}

// Locker 是文件锁的领域接口；业务代码依赖这个抽象。
type Locker interface {
	// Acquire 原子地获取一把锁；锁已存在且未过期返回 ErrLocked。
	// Force=true 时若锁文件存在则先删除（调用方需自行审计）。
	Acquire(name string, opts AcquireOptions) (*Metadata, error)
	// Release 校验 owner 后释放锁；owner 不匹配返回 ErrOwnerMismatch。
	Release(name string, ownerID string) error
	// Inspect 返回锁的 metadata；不存在返回 nil, nil（非错误）。
	Inspect(name string) (*Metadata, error)
	// ForceRelease 不校验 owner 直接释放；调用方必须先写审计。
	ForceRelease(name string) error
	// SweepStale 扫描 root 下所有锁文件，清理 TTL 已过期的；返回被清理的锁名列表。
	SweepStale() ([]string, error)
	// Path 返回锁文件绝对路径（便于日志/调试）。
	Path(name string) string
}

// FSLocker 是 Locker 的文件系统实现。
type FSLocker struct {
	root string // 锁文件根目录（来自 SALVAGE_METADATA_ROOT）
	host string // 缓存的主机名
}

// New 构造一个基于本地/NAS 文件系统的 Locker。
//
// root 必须在 config.validate 阶段已校验为可写目录，本函数不做额外校验。
func New(root string) *FSLocker {
	host, err := os.Hostname()
	if err != nil {
		host = "unknown"
	}
	return &FSLocker{root: root, host: host}
}

// Path 拼接锁文件的绝对路径。
//
// 锁名允许使用 ":" 作为业务命名空间分隔符（如 "archive:<uuid>"），
// 文件名层面会替换为 "/"，从而把 archive 锁聚合到子目录便于运维。
func (l *FSLocker) Path(name string) string {
	rel := strings.ReplaceAll(name, ":", string(filepath.Separator))
	return filepath.Join(l.root, rel+lockFileExt)
}

// Acquire 见 Locker 接口注释。
func (l *FSLocker) Acquire(name string, opts AcquireOptions) (*Metadata, error) {
	if name == "" {
		return nil, errors.New("filelock: lock name required")
	}
	if opts.OwnerID == "" || opts.Owner == "" {
		return nil, errors.New("filelock: owner_id and owner required")
	}
	if opts.TTL <= 0 {
		return nil, errors.New("filelock: ttl must be > 0")
	}

	path := l.Path(name)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, fmt.Errorf("mkdir lock dir: %w", err)
	}

	// Force=true：先尝试清掉已存在的锁（调用方负责审计）
	if opts.Force {
		if rmErr := os.Remove(path); rmErr != nil && !errors.Is(rmErr, os.ErrNotExist) {
			return nil, fmt.Errorf("force remove existing lock: %w", rmErr)
		}
	}

	now := time.Now().UTC()
	meta := &Metadata{
		LockName:   name,
		OwnerID:    opts.OwnerID,
		Owner:      opts.Owner,
		Host:       l.host,
		PID:        os.Getpid(),
		Trigger:    opts.Trigger,
		AcquiredAt: now,
		ExpiresAt:  now.Add(opts.TTL),
		Payload:    opts.Payload,
	}
	raw, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("marshal meta: %w", err)
	}

	// O_CREAT|O_EXCL 原子创建；文件已存在 → 锁被占用
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		if errors.Is(err, os.ErrExist) {
			// 文件已存在 → 检查是否 stale，stale 自动接管
			existing, inspectErr := l.Inspect(name)
			if inspectErr != nil {
				if errors.Is(inspectErr, ErrCorrupted) {
					// 损坏锁可强行覆盖
					_ = os.Remove(path)
					return l.Acquire(name, opts)
				}
				return nil, inspectErr
			}
			if existing != nil && existing.IsStale(now) {
				_ = os.Remove(path)
				return l.Acquire(name, opts)
			}
			return nil, ErrLocked
		}
		return nil, fmt.Errorf("open lock file: %w", err)
	}
	if _, writeErr := f.Write(raw); writeErr != nil {
		_ = f.Close()
		_ = os.Remove(path)
		return nil, fmt.Errorf("write lock file: %w", writeErr)
	}
	if closeErr := f.Close(); closeErr != nil {
		_ = os.Remove(path)
		return nil, fmt.Errorf("close lock file: %w", closeErr)
	}
	return meta, nil
}

// Release 见 Locker 接口注释。
func (l *FSLocker) Release(name string, ownerID string) error {
	path := l.Path(name)
	meta, err := l.Inspect(name)
	if err != nil {
		return err
	}
	if meta == nil {
		return ErrNotHeld
	}
	if meta.OwnerID != ownerID {
		return ErrOwnerMismatch
	}
	if rmErr := os.Remove(path); rmErr != nil {
		if errors.Is(rmErr, os.ErrNotExist) {
			return ErrNotHeld
		}
		return fmt.Errorf("remove lock file: %w", rmErr)
	}
	return nil
}

// Inspect 见 Locker 接口注释。
func (l *FSLocker) Inspect(name string) (*Metadata, error) {
	raw, err := os.ReadFile(l.Path(name))
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		return nil, fmt.Errorf("read lock file: %w", err)
	}
	var meta Metadata
	if jsonErr := json.Unmarshal(raw, &meta); jsonErr != nil {
		return nil, ErrCorrupted
	}
	return &meta, nil
}

// ForceRelease 见 Locker 接口注释；不校验 owner，调用方必须先写审计。
func (l *FSLocker) ForceRelease(name string) error {
	if rmErr := os.Remove(l.Path(name)); rmErr != nil {
		if errors.Is(rmErr, os.ErrNotExist) {
			return ErrNotHeld
		}
		return fmt.Errorf("force remove lock file: %w", rmErr)
	}
	return nil
}

// SweepStale 见 Locker 接口注释；服务启动期 + 后台 sweep 调用。
func (l *FSLocker) SweepStale() ([]string, error) {
	cleaned := make([]string, 0)
	now := time.Now().UTC()
	walkErr := filepath.Walk(l.root, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		if info.IsDir() {
			return nil
		}
		if !strings.HasSuffix(path, lockFileExt) {
			return nil
		}
		raw, readErr := os.ReadFile(path)
		if readErr != nil {
			return nil // 读不出来跳过，下次再扫
		}
		var meta Metadata
		if jsonErr := json.Unmarshal(raw, &meta); jsonErr != nil {
			// 损坏文件直接清理
			_ = os.Remove(path)
			cleaned = append(cleaned, filepath.Base(path))
			return nil
		}
		if meta.IsStale(now) {
			_ = os.Remove(path)
			cleaned = append(cleaned, meta.LockName)
		}
		return nil
	})
	if walkErr != nil && !errors.Is(walkErr, os.ErrNotExist) {
		return cleaned, fmt.Errorf("walk lock dir: %w", walkErr)
	}
	return cleaned, nil
}

// NewLockOwnerID 帮助调用方生成强随机 owner_id（无业务侧 ID 时用）。
func NewLockOwnerID() string {
	return uuid.New().String()
}
