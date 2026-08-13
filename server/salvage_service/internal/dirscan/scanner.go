// Package dirscan — 清扫目录扫描器（清扫重做·阶段一）
//
// 职责: 对任意本地文件夹路径做目录级摘要扫描，产出 []domain.DirNode。
//       浅扫 = 只下钻到 ShallowMaxDepth 层（超深子树剪枝跳过），size 仅累计到该层、不算扩展名构成；
//             网络盘只看结构与浅层占用，秒回；要某夹完整大小再对它单独深扫。
//       深扫 = 建全部目录节点 + 扩展名构成，全量遍历，深层文件 size 归到最近已建祖先，保证大小准确。
// 场景: dirscan.Service 编排调用；解耦归档项目，输入仅路径 + 深度。
// 可替换性: 无状态（参数即配置）；created_at 平台差异由 build tag 文件隔离。
package dirscan

import (
	"context"
	"io/fs"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// Config 扫描器配置。
type Config struct {
	ShallowMaxDepth int // 浅扫建节点的最大深度（深扫无限）
	ProgressEvery   int // 每建 N 个目录节点回调一次进度
}

// DefaultConfig 默认：浅扫到第 3 层（对齐 composition compShallowMaxDepth），每 200 目录回调。
func DefaultConfig() Config {
	return Config{ShallowMaxDepth: 3, ProgressEvery: 200}
}

func (c Config) withDefaults() Config {
	if c.ShallowMaxDepth <= 0 {
		c.ShallowMaxDepth = 3
	}
	if c.ProgressEvery <= 0 {
		c.ProgressEvery = 200
	}
	return c
}

// Scanner 无状态目录扫描器。
type Scanner struct {
	cfg Config
}

// NewScanner 构造扫描器。
func NewScanner(cfg Config) *Scanner {
	return &Scanner{cfg: cfg.withDefaults()}
}

// dirAgg 是扫描期的可变目录聚合节点。
type dirAgg struct {
	path     string
	parent   string
	name     string
	depth    int
	modTime  time.Time
	created  *time.Time

	// 直接归属本节点的文件（含因超深度上卷的文件）
	selfSize  int64
	selfFiles int64
	ext       map[string]*extAcc // 仅深扫填

	// 子树内最新文件 mtime
	latestMtime time.Time

	// rollup 产出（含整棵子树）
	totalSize  int64
	totalFiles int64
}

type extAcc struct {
	bytes int64
	count int64
}

// Scan 遍历 root，按深度模式产出目录摘要列表。onProgress 可为 nil。
func (s *Scanner) Scan(
	ctx context.Context,
	root string,
	depth domain.DirScanDepth,
	onProgress func(dirsWalked int64),
) ([]domain.DirNode, error) {
	root = filepath.Clean(root)
	deep := depth == domain.DirScanDepthDeep

	// 建节点的最大深度：深扫无限（-1），浅扫到 ShallowMaxDepth
	maxNodeDepth := -1
	if !deep {
		maxNodeDepth = s.cfg.ShallowMaxDepth
	}

	dirs := make(map[string]*dirAgg, 256)
	var dirsWalked int64

	walkErr := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			// 单节点不可读不致命：跳过该子树，整体继续
			if d != nil && d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}

		nodeDepth := relDepth(root, path)

		if d.IsDir() {
			// 浅扫：超出建节点深度即剪枝整棵子树（不下钻），size 只累计到 ShallowMaxDepth 层。
			// 杜绝网络盘(SMB)全量 walk 的逐目录往返——这是"快速概览"的关键。
			// 深扫 maxNodeDepth=-1，永不命中此分支，仍全量精确。
			if maxNodeDepth >= 0 && nodeDepth > maxNodeDepth {
				return fs.SkipDir
			}
			info, infoErr := d.Info()
			agg := &dirAgg{
				path:  path,
				name:  baseName(path),
				depth: nodeDepth,
				ext:   map[string]*extAcc{},
			}
			if path != root {
				agg.parent = filepath.Dir(path)
			}
			if infoErr == nil {
				agg.modTime = info.ModTime()
				agg.created = fileCreatedAt(info)
			}
			dirs[path] = agg
			dirsWalked++
			if onProgress != nil && dirsWalked%int64(s.cfg.ProgressEvery) == 0 {
				onProgress(dirsWalked)
			}
			return nil
		}

		// 文件：归到最近的已建祖先目录
		owner := nearestBuiltDir(dirs, path, root)
		if owner == nil {
			return nil
		}
		info, infoErr := d.Info()
		if infoErr != nil {
			return nil
		}
		size := info.Size()
		owner.selfSize += size
		owner.selfFiles++
		if mt := info.ModTime(); mt.After(owner.latestMtime) {
			owner.latestMtime = mt
		}
		if deep {
			ext := extOf(baseName(path))
			b := owner.ext[ext]
			if b == nil {
				b = &extAcc{}
				owner.ext[ext] = b
			}
			b.bytes += size
			b.count++
		}
		return nil
	})
	if walkErr != nil {
		return nil, walkErr
	}

	rollup(dirs)
	return toNodes(dirs, deep), nil
}

// nearestBuiltDir 从文件路径向上找最近的已建目录节点（处理超深度上卷）。
func nearestBuiltDir(dirs map[string]*dirAgg, filePath, root string) *dirAgg {
	parent := filepath.Dir(filePath)
	for {
		if agg, ok := dirs[parent]; ok {
			return agg
		}
		if parent == root || len(parent) <= len(root) {
			return nil
		}
		up := filepath.Dir(parent)
		if up == parent {
			return nil
		}
		parent = up
	}
}

// rollup 自底向上汇总：total = self + 子节点 total；latestMtime 取子树最大。
func rollup(dirs map[string]*dirAgg) {
	// 按 depth 降序处理，保证子节点先于父节点完成汇总
	aggs := make([]*dirAgg, 0, len(dirs))
	for _, a := range dirs {
		aggs = append(aggs, a)
	}
	sort.Slice(aggs, func(i, j int) bool { return aggs[i].depth > aggs[j].depth })

	for _, a := range aggs {
		a.totalSize += a.selfSize
		a.totalFiles += a.selfFiles
		if a.parent == "" {
			continue
		}
		p, ok := dirs[a.parent]
		if !ok {
			continue
		}
		p.totalSize += a.totalSize
		p.totalFiles += a.totalFiles
		if a.latestMtime.After(p.latestMtime) {
			p.latestMtime = a.latestMtime
		}
	}
}

// toNodes 把聚合树转成持久化形态。
func toNodes(dirs map[string]*dirAgg, deep bool) []domain.DirNode {
	out := make([]domain.DirNode, 0, len(dirs))
	for _, a := range dirs {
		node := domain.DirNode{
			Path:      a.path,
			Name:      a.name,
			Depth:     a.depth,
			SizeBytes: a.totalSize,
			FileCount: a.totalFiles,
		}
		if a.parent != "" {
			parent := a.parent
			node.ParentPath = &parent
		}
		if !a.modTime.IsZero() {
			mt := a.modTime.UTC()
			node.ModifiedAt = &mt
		}
		if !a.latestMtime.IsZero() {
			lt := a.latestMtime.UTC()
			node.LatestChildMtime = &lt
		}
		node.CreatedAtFS = a.created
		if deep && len(a.ext) > 0 {
			comp := make(map[string]domain.ExtStat, len(a.ext))
			for ext, b := range a.ext {
				comp[ext] = domain.ExtStat{Bytes: b.bytes, Count: b.count}
			}
			node.ExtComposition = comp
		} else {
			node.ExtComposition = map[string]domain.ExtStat{}
		}
		out = append(out, node)
	}
	return out
}

// relDepth 计算 path 相对 root 的层级（root=0）。
func relDepth(root, path string) int {
	if path == root {
		return 0
	}
	rel, err := filepath.Rel(root, path)
	if err != nil {
		return 0
	}
	rel = filepath.ToSlash(rel)
	return strings.Count(rel, "/") + 1
}

// baseName 取路径最后一段。
func baseName(path string) string {
	return filepath.Base(path)
}

// extOf 取小写扩展名（不含点）；无扩展名返回 ""。
func extOf(name string) string {
	ext := filepath.Ext(name)
	if ext == "" {
		return ""
	}
	return strings.ToLower(strings.TrimPrefix(ext, "."))
}
