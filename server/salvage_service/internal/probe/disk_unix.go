//go:build !windows

// diskUsage Unix 实现：调用 syscall.Statfs。
package probe

import (
	"syscall"
)

// diskUsage 返回 (total, free, err)；err != nil 视为 offline。
func diskUsage(path string) (uint64, uint64, error) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(path, &st); err != nil {
		return 0, 0, err
	}
	total := uint64(st.Bsize) * st.Blocks
	free := uint64(st.Bsize) * st.Bavail
	return total, free, nil
}
