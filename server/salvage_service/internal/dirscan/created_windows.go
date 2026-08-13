//go:build windows

package dirscan

import (
	"io/fs"
	"syscall"
	"time"
)

// fileCreatedAt 取文件系统创建时间（Windows birth time）。
// Go 标准库 fs.FileInfo 不直接暴露 birth time，需经 syscall.Win32FileAttributeData。
func fileCreatedAt(info fs.FileInfo) *time.Time {
	data, ok := info.Sys().(*syscall.Win32FileAttributeData)
	if !ok {
		return nil
	}
	t := time.Unix(0, data.CreationTime.Nanoseconds()).UTC()
	return &t
}
