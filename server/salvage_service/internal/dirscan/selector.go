// Package dirscan — Selector（阶段三：规则 / 智能删除目标选取）
//
// 职责: 在某次扫描结果集（[]domain.DirNode）内，按策略算出待删目标路径集 —— 纯函数，无 IO。
//
//	规则删: 按 RuleSpec（名正则 / 体量阈 / 闲置天数）逐节点「与」匹配。
//	智能删: 识别版本号目录正则 + 缓存/临时目录名表，生成可回收候选。
//
// 场景: deleter 在 mode=rule/smart 时调用，选出 targets 后仍走完全相同的 deleteOne + 5 重护栏。
// 可替换性: 不触磁盘、不依赖 Service 状态；选取与执行解耦（机制 vs 策略）。
package dirscan

import (
	"fmt"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// smartVersionRe 是智能删除版本号目录正则（编译一次复用，源自 domain 唯一定义）。
var smartVersionRe = regexp.MustCompile(domain.SmartVersionDirPattern)

// selectByRule 按 RuleSpec 在扫描结果集内选出匹配目录路径集（结果已 filepath.Clean）。
//
// 注意: 只负责选取，不做护栏 —— 选出的路径仍由 deleteOne 逐一过 5 重护栏，零绕过。
// 跳过扫描根本身（depth==0），避免规则误命中整盘根。
func selectByRule(dirs []domain.DirNode, spec domain.RuleSpec) ([]string, error) {
	if !spec.HasAnyCondition() {
		return nil, fmt.Errorf("rule spec 至少需给定一个匹配维度")
	}

	var nameRe *regexp.Regexp
	if spec.NamePattern != nil && *spec.NamePattern != "" {
		compiled, err := regexp.Compile(*spec.NamePattern)
		if err != nil {
			return nil, fmt.Errorf("name_pattern 正则非法: %w", err)
		}
		nameRe = compiled
	}

	var idleBefore *time.Time
	if spec.IdleDays != nil {
		if *spec.IdleDays < 0 {
			return nil, fmt.Errorf("idle_days 不能为负")
		}
		cutoff := time.Now().Add(-time.Duration(*spec.IdleDays) * 24 * time.Hour)
		idleBefore = &cutoff
	}

	out := make([]string, 0, len(dirs))
	for i := range dirs {
		node := dirs[i]
		if node.Depth == 0 {
			continue
		}
		if !ruleMatchesNode(node, spec, nameRe, idleBefore) {
			continue
		}
		out = append(out, filepath.Clean(node.Path))
	}
	return out, nil
}

// ruleMatchesNode 判断单个目录节点是否「与」命中全部给定维度。
func ruleMatchesNode(node domain.DirNode, spec domain.RuleSpec, nameRe *regexp.Regexp, idleBefore *time.Time) bool {
	if nameRe != nil && !nameRe.MatchString(node.Name) {
		return false
	}
	if spec.MinSizeBytes != nil && node.SizeBytes < *spec.MinSizeBytes {
		return false
	}
	if spec.MaxSizeBytes != nil && node.SizeBytes > *spec.MaxSizeBytes {
		return false
	}
	if idleBefore != nil {
		latest := latestActivity(node)
		if latest == nil {
			return false // 无时间信息：闲置判定无法成立，保守不选
		}
		if !latest.Before(*idleBefore) {
			return false
		}
	}
	return true
}

// latestActivity 取节点最新活动时间：优先子树最新 mtime，退化到目录自身 mtime。
func latestActivity(node domain.DirNode) *time.Time {
	if node.LatestChildMtime != nil {
		return node.LatestChildMtime
	}
	if node.ModifiedAt != nil {
		return node.ModifiedAt
	}
	return nil
}

// selectSmart 在扫描结果集内生成智能候选：缓存/临时目录名 + 版本号目录正则。
//
// 去重 + 不下钻已选祖先: 若某目录已入选，其子孙不再单独入选（删父即删子，避免重复 / 冲突）。
// 跳过扫描根本身（depth==0）。
func selectSmart(dirs []domain.DirNode) []string {
	hits := make([]string, 0, len(dirs))
	for i := range dirs {
		node := dirs[i]
		if node.Depth == 0 {
			continue
		}
		if !isSmartCandidate(node.Name) {
			continue
		}
		hits = append(hits, filepath.Clean(node.Path))
	}
	return dedupCoveredPaths(hits)
}

// isSmartCandidate 判断目录名是否为智能可回收候选（缓存名表 或 版本号正则）。
func isSmartCandidate(name string) bool {
	if _, ok := domain.SmartCacheDirNames[strings.ToLower(name)]; ok {
		return true
	}
	if smartVersionRe.MatchString(name) {
		return true
	}
	return false
}

// dedupCoveredPaths 去掉「已被某个已选祖先覆盖」的路径（删父即删子，防重复操作）。
func dedupCoveredPaths(paths []string) []string {
	out := make([]string, 0, len(paths))
	for _, p := range paths {
		covered := false
		for _, other := range paths {
			if other == p {
				continue
			}
			if isSubPath(other, p) {
				covered = true
				break
			}
		}
		if !covered {
			out = append(out, p)
		}
	}
	return out
}

// isSubPath 判断 child 是否为 parent 的真子路径。
func isSubPath(parent, child string) bool {
	rel, err := filepath.Rel(parent, child)
	if err != nil {
		return false
	}
	if rel == "." || rel == "" {
		return false
	}
	return !strings.HasPrefix(rel, "..")
}
