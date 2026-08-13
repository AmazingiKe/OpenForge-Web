// names.go 定义文件锁的命名约定（避免业务侧散落字面量）。
package filelock

import (
	"fmt"

	"github.com/google/uuid"
)

// 业务锁名常量（全局唯一类）
const (
	// ScanLockName 是全局扫描锁；同时只能有一个 scan job。
	ScanLockName = "scan"
)

// ArchiveLockName 生成项目级归档锁名（按项目隔离，可并行归档不同项目）。
func ArchiveLockName(projectID uuid.UUID) string {
	return fmt.Sprintf("archive:%s", projectID.String())
}

// ScavengeLockName 生成项目级清扫锁名。
func ScavengeLockName(projectID uuid.UUID) string {
	return fmt.Sprintf("scavenge:%s", projectID.String())
}
