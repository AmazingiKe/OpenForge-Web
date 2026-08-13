// Package dirscan — 删除护栏（阶段二）
//
// 职责: 对「待删目录路径」做多重安全校验，杜绝越权/误删根盘/穿透软链。
//
//	核心防线: 目标必须是某次扫描结果集内、扫描根下的真子目录。
//
// 场景: deleter 执行删除前逐路径校验；任一项不过即拒绝该路径（不中断其余）。
// 可替换性: 纯函数 + 常量表；护栏策略集中此处，删除执行不内联任何校验分支。
package dirscan

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// systemProtectedNames 是任意层级命中即拒删的系统关键目录名（小写比较）。
// 归档盘下正常业务目录极少与这些重名；保守拒绝换取「绝不误删系统盘」。
var systemProtectedNames = map[string]struct{}{
	"windows":             {},
	"system32":            {},
	"program files":       {},
	"program files (x86)": {},
	"programdata":         {},
	"$recycle.bin":        {},
	"boot":                {},
	"perflogs":            {},
	"recovery":            {},
	"etc":                 {},
	"bin":                 {},
	"sbin":                {},
	"usr":                 {},
	"var":                 {},
	"sys":                 {},
	"proc":                {},
	"dev":                 {},
	"lib":                 {},
}

// errGuard 包装护栏拒绝原因（带中文，直接落审计/前端）。
func errGuard(reason string) error {
	return errors.New(reason)
}

// validateDeleteTarget 校验单个删除目标；返回规范化后的绝对路径与错误。
//
// 五重校验（全过才放行）：
//  1. 目标 ∈ 扫描结果集（allowed，防伪造路径）
//  2. 是扫描根的真子目录（filepath.Rel 不含 ".."、非 "."，防删根/逃逸）
//  3. 顶层段非回收站目录（防递归删自己的 .trash）
//  4. 各路径段非系统保护名（防误删系统盘关键目录）
//  5. 非软链接（Lstat，防穿透删真实数据）
func validateDeleteTarget(root, target string, allowed map[string]struct{}) (string, error) {
	clean := filepath.Clean(target)

	if _, ok := allowed[clean]; !ok {
		return "", errGuard("路径不在该次扫描结果内，拒绝删除")
	}

	rel, err := filepath.Rel(filepath.Clean(root), clean)
	if err != nil {
		return "", fmt.Errorf("解析相对路径失败: %w", err)
	}
	if rel == "." || rel == "" || strings.HasPrefix(rel, "..") {
		return "", errGuard("目标为扫描根本身或越出扫描根，拒绝删除")
	}

	segments := strings.Split(rel, string(filepath.Separator))
	if len(segments) > 0 && strings.EqualFold(segments[0], domain.TrashDirName) {
		return "", errGuard("回收站目录不可删除")
	}
	for _, seg := range segments {
		if _, hit := systemProtectedNames[strings.ToLower(seg)]; hit {
			return "", errGuard(fmt.Sprintf("路径含系统保护目录 %q，拒绝删除", seg))
		}
	}

	info, err := os.Lstat(clean)
	if err != nil {
		return "", fmt.Errorf("目标不可访问: %w", err)
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return "", errGuard("目标是软链接，拒绝删除（防穿透）")
	}
	if !info.IsDir() {
		return "", errGuard("目标不是目录，拒绝删除")
	}

	return clean, nil
}

// validateTargetRoot 校验迁入根：必须是已存在的真实目录，且非软链接（防穿透写入）。
func validateTargetRoot(targetRoot string) error {
	clean := filepath.Clean(targetRoot)
	info, err := os.Lstat(clean)
	if err != nil {
		return errGuard(fmt.Sprintf("目标根不可访问: %v", err))
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return errGuard("目标根是软链接，拒绝迁入（防穿透）")
	}
	if !info.IsDir() {
		return errGuard("目标根不是目录，拒绝迁入")
	}
	return nil
}

// validateMigrateTarget 校验单个迁移源并算出迁入落点 dest；返回规范化源路径、落点、错误。
//
// 复用删除护栏的源侧防线（结果集 / 真子目录 / 回收站 / 系统名 / 软链接），额外校验：
//
//	· 落点 dest = targetRoot/<源相对扫描根的结构>，不得已存在（防覆盖）
//	· dest 不得落在源自身之下（防自包含递归）
func validateMigrateTarget(root, targetRoot, source string, allowed map[string]struct{}) (string, string, error) {
	clean, err := validateDeleteTarget(root, source, allowed) // 源侧 5 重护栏零绕过
	if err != nil {
		return "", "", err
	}

	rel, err := filepath.Rel(filepath.Clean(root), clean)
	if err != nil {
		return "", "", fmt.Errorf("计算迁入相对结构失败: %w", err)
	}
	dest := filepath.Join(filepath.Clean(targetRoot), rel)

	if _, statErr := os.Lstat(dest); statErr == nil {
		return "", "", errGuard(fmt.Sprintf("目标落点已存在，拒绝覆盖: %s", dest))
	}
	if isWithin(clean, dest) {
		return "", "", errGuard("目标落点位于源目录之内，拒绝迁移（防自包含递归）")
	}

	return clean, dest, nil
}

// isWithin 判断 child 是否等于 parent 或位于 parent 之下。
func isWithin(parent, child string) bool {
	rel, err := filepath.Rel(filepath.Clean(parent), filepath.Clean(child))
	if err != nil {
		return false
	}
	if rel == "." {
		return true
	}
	return !strings.HasPrefix(rel, "..")
}

// validateAlignSource 校验对齐源（活动项目侧缺失目录），并算出归档落点 dest。
//
// 五重校验（全过才放行）：
//  1. 源是 projectRoot 的真子目录（filepath.Rel 不含 ".."、非 "."，防越界 / 删根）
//  2. 各路径段非系统保护名（防误碰系统盘关键目录）
//  3. 源真实存在且是目录（无则视为快照过期，拒绝）
//  4. 源非软链接（防穿透读真实数据）
//  5. 落点 dest = targetRoot/<源相对 projectRoot 结构> 不得已存在（防覆盖归档现状）
func validateAlignSource(projectRoot, targetRoot, source string) (string, string, error) {
	clean := filepath.Clean(source)
	cleanProj := filepath.Clean(projectRoot)

	rel, err := filepath.Rel(cleanProj, clean)
	if err != nil {
		return "", "", fmt.Errorf("解析相对项目根失败: %w", err)
	}
	if rel == "." || rel == "" || strings.HasPrefix(rel, "..") {
		return "", "", errGuard("对齐源越出活动项目根，拒绝")
	}

	segments := strings.Split(rel, string(filepath.Separator))
	for _, seg := range segments {
		if _, hit := systemProtectedNames[strings.ToLower(seg)]; hit {
			return "", "", errGuard(fmt.Sprintf("对齐源含系统保护目录 %q，拒绝", seg))
		}
	}

	info, err := os.Lstat(clean)
	if err != nil {
		return "", "", errGuard(fmt.Sprintf("对齐源不可访问（快照可能过期，请先重扫）: %v", err))
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return "", "", errGuard("对齐源是软链接，拒绝（防穿透）")
	}
	if !info.IsDir() {
		return "", "", errGuard("对齐源不是目录，拒绝")
	}

	dest := filepath.Join(filepath.Clean(targetRoot), rel)
	if _, statErr := os.Lstat(dest); statErr == nil {
		return "", "", errGuard(fmt.Sprintf("归档落点已存在，拒绝覆盖: %s", dest))
	}

	return clean, dest, nil
}

// trashDestFor 计算软删落点：root/.salvage_trash/<batchID>/<相对结构>。
// 保留相对结构避免不同子树同名冲突；与 root 同卷，os.Rename 无跨盘成本。
func trashDestFor(root, batchID, cleanTarget string) (string, error) {
	rel, err := filepath.Rel(filepath.Clean(root), cleanTarget)
	if err != nil {
		return "", fmt.Errorf("计算回收站落点失败: %w", err)
	}
	return filepath.Join(filepath.Clean(root), domain.TrashDirName, batchID, rel), nil
}
