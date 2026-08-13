//go:build windows

// diskUsage Windows 实现：调用 GetDiskFreeSpaceExW。
package probe

import (
	"golang.org/x/sys/windows"
)

// diskUsage 返回 (total, free, err)；err != nil 视为 offline。
func diskUsage(path string) (uint64, uint64, error) {
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return 0, 0, err
	}
	var freeAvail, totalBytes, totalFree uint64
	if err := windows.GetDiskFreeSpaceEx(p, &freeAvail, &totalBytes, &totalFree); err != nil {
		return 0, 0, err
	}
	return totalBytes, freeAvail, nil
}
