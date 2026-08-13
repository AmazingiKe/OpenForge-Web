//go:build !windows

package dirscan

import (
	"io/fs"
	"time"
)

// fileCreatedAt 非 Windows 平台无统一 birth time（Go 标准库不暴露），回落 nil。
func fileCreatedAt(_ fs.FileInfo) *time.Time {
	return nil
}
