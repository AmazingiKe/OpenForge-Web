// Package radar — CompositionScanner
//
// 职责: 并发遍历单个项目目录（TrueNAS filesystem.listdir），聚合出「项目构成」四维度：
//
//	文件类型分布 + Top N 子目录占比 + 多层目录树 + 总量。
//
// 场景: 手动触发的单项目 / 全局构成扫描；进度与结果由上层 CompositionService 编排落库。
// 可替换性: 依赖 FSLister 抽象（一次 listdir），与 TrueNAS 解耦，可注入本地 FS / mock 单测。
package radar

import (
	"context"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// 扫描安全阀与展示参数默认值（具名常量，非魔法值）
const (
	compDefaultMaxDepth     = 14               // 深扫遍历最大深度（保证 size 准确，深于此截断）
	compShallowMaxDepth     = 3                // 浅扫遍历最大深度（快速估算文件夹+大小，size 为浅层近似 → partial）
	compDefaultTreeDepth    = 3                // 目录树展示深度（仅可视化下钻用）
	compDefaultTreeTopN     = 50               // 每个树节点保留的最大子节点数（按 size）
	compDefaultTopDirsN     = 12               // Top N 子目录数量
	compDefaultFileTypeTopN = 40               // 文件类型桶上限，超出折叠进「其他」
	compDefaultWalkBudget   = 10 * time.Minute // 单项目遍历总预算
	compDefaultMaxRPC       = 200000           // listdir 调用次数硬上限（runaway 兜底）
	compDefaultMaxRetries   = 3                // 单次 listdir 失败重试次数（应对 NAS 瞬时限流）
	compProgressEvery       = 40               // 每 N 次 listdir 上报一次进度

	fsTypeDirectory = "DIRECTORY"
	otherFileType   = "(其他)"
)

// FSEntry 是一次目录列举的单个条目（与 TrueNAS filesystem.listdir 字段对齐）。
type FSEntry struct {
	Name string
	Path string
	Type string // DIRECTORY / FILE / SYMLINK / ...
	Size int64
}

// FSLister 是构成扫描需要的最小文件系统能力：列出单层目录。
// truenas adapter 实现它；测试可注入内存实现。
type FSLister interface {
	Listdir(ctx context.Context, path string) ([]FSEntry, error)
}

// CompositionConfig 是扫描器运行参数；零值经 withDefaults 填充。
type CompositionConfig struct {
	Concurrency  int
	MaxDepth     int
	TreeDepth    int
	TreeTopN     int
	TopDirsN     int
	FileTypeTopN int
	WalkBudget   time.Duration
	MaxRPC       int
	MaxRetries   int
}

func (c CompositionConfig) withDefaults() CompositionConfig {
	out := c
	if out.Concurrency <= 0 {
		out.Concurrency = 8
	}
	if out.MaxDepth <= 0 {
		out.MaxDepth = compDefaultMaxDepth
	}
	if out.TreeDepth <= 0 {
		out.TreeDepth = compDefaultTreeDepth
	}
	if out.TreeTopN <= 0 {
		out.TreeTopN = compDefaultTreeTopN
	}
	if out.TopDirsN <= 0 {
		out.TopDirsN = compDefaultTopDirsN
	}
	if out.FileTypeTopN <= 0 {
		out.FileTypeTopN = compDefaultFileTypeTopN
	}
	if out.WalkBudget <= 0 {
		out.WalkBudget = compDefaultWalkBudget
	}
	if out.MaxRPC <= 0 {
		out.MaxRPC = compDefaultMaxRPC
	}
	if out.MaxRetries < 0 {
		out.MaxRetries = compDefaultMaxRetries
	}
	return out
}

// CompositionScanner 是无状态扫描器（参数即配置），可被并发复用。
type CompositionScanner struct {
	cfg CompositionConfig
}

// NewCompositionScanner 构造扫描器。
func NewCompositionScanner(cfg CompositionConfig) *CompositionScanner {
	return &CompositionScanner{cfg: cfg.withDefaults()}
}

// cnode 是扫描期的可变目录节点；selfBytes 含「直接文件」+「超过展示深度但归属本节点的文件」。
type cnode struct {
	name     string
	relPath  string
	depth    int
	children []*cnode

	selfBytes int64
	selfFiles int64

	// rollup 产出（扫描后单线程汇总，含整棵子树）
	totalBytes int64
	totalFiles int64
}

// extBucket 是单扩展名的聚合累加器。
type extBucket struct {
	bytes int64
	count int64
}

// ScanParams 是单次扫描的运行参数（策略由调用方注入，机制在 Scanner）。
// 零值字段回落 cfg 默认；WalkBudget / MaxRPC 支持 settings 表动态下发。
type ScanParams struct {
	MaxDepth   int           // <=0 → cfg.MaxDepth（深扫）；浅扫传 compShallowMaxDepth
	WalkBudget time.Duration // <=0 → cfg.WalkBudget
	MaxRPC     int           // <=0 → cfg.MaxRPC
}

// Scan 并发遍历 nasRoot，产出该项目的完整构成。
//
// onProgress 可为 nil；非 nil 时每 compProgressEvery 次 listdir 回调一次（files, dirs 当前累计）。
// 任一安全阀触发（预算 / RPC 上限 / 深度截断 / 取消）→ Partial=true + StopReason，
// 调用方据此决定落库策略（残值不得标记为完整测量）。
func (s *CompositionScanner) Scan(
	ctx context.Context,
	lister FSLister,
	projectID uuid.UUID,
	nasRoot string,
	params ScanParams,
	onProgress func(files, dirs int64),
) (*domain.Composition, error) {

	// 深度策略由调用方按 lane kind 注入（机制 vs 策略分离）；0 回落 cfg 默认深扫
	effectiveMaxDepth := s.cfg.MaxDepth
	if params.MaxDepth > 0 {
		effectiveMaxDepth = params.MaxDepth
	}
	effectiveWalkBudget := s.cfg.WalkBudget
	if params.WalkBudget > 0 {
		effectiveWalkBudget = params.WalkBudget
	}
	effectiveMaxRPC := s.cfg.MaxRPC
	if params.MaxRPC > 0 {
		effectiveMaxRPC = params.MaxRPC
	}

	deadline := time.Now().Add(effectiveWalkBudget)

	var (
		totalBytes     atomic.Int64
		fileCount      atomic.Int64
		dirCount       atomic.Int64
		rpc            atomic.Int64
		stopped        atomic.Bool
		stopReason     atomic.Value // string
		depthTruncated atomic.Bool  // 有目录因超出 maxDepth 未递归 → size 为浅层近似

		mu     sync.Mutex // 保护 extAgg 与所有 cnode 字段写
		extAgg = make(map[string]*extBucket, 64)

		sem = make(chan struct{}, s.cfg.Concurrency)
		wg  sync.WaitGroup
	)

	rootNode := &cnode{name: baseName(nasRoot), relPath: ".", depth: 0}

	markStop := func(reason string) {
		stopReason.Store(reason)
		stopped.Store(true)
	}

	var visit func(path, relPath string, depth int, nearest *cnode)
	visit = func(path, relPath string, depth int, nearest *cnode) {
		defer wg.Done()

		switch {
		case rpc.Load() >= int64(effectiveMaxRPC):
			markStop("max_rpc")
		case time.Now().After(deadline):
			markStop("budget_exceeded")
		case ctx.Err() != nil:
			markStop("ctx_cancel")
		}
		if stopped.Load() {
			return
		}

		sem <- struct{}{}
		entries, err := s.listdirRetry(ctx, lister, path)
		<-sem
		n := rpc.Add(1)
		if onProgress != nil && n%compProgressEvery == 0 {
			onProgress(fileCount.Load(), dirCount.Load())
		}
		if err != nil {
			// 单目录失败不致命：跳过该子树，整体继续
			return
		}

		for _, e := range entries {
			if e.Type == fsTypeDirectory {
				dirCount.Add(1)
				childRel := joinRel(relPath, e.Name)

				nextNearest := nearest
				if depth < s.cfg.TreeDepth {
					child := &cnode{name: e.Name, relPath: childRel, depth: depth + 1}
					mu.Lock()
					nearest.children = append(nearest.children, child)
					mu.Unlock()
					nextNearest = child
				}

				if isSkippedDir(e.Name) {
					continue
				}
				if depth+1 <= effectiveMaxDepth {
					wg.Add(1)
					go visit(e.Path, childRel, depth+1, nextNearest)
				} else {
					// 更深层未遍历 → 该目录 size 未计入，结果只是下界，必须标 partial
					depthTruncated.Store(true)
				}
				continue
			}

			// 文件
			fileCount.Add(1)
			totalBytes.Add(e.Size)
			ext := extOf(e.Name)
			mu.Lock()
			b := extAgg[ext]
			if b == nil {
				b = &extBucket{}
				extAgg[ext] = b
			}
			b.bytes += e.Size
			b.count++
			nearest.selfBytes += e.Size
			nearest.selfFiles++
			mu.Unlock()
		}
	}

	wg.Add(1)
	go visit(nasRoot, ".", 0, rootNode)
	wg.Wait()

	// 自底向上汇总树（单线程，无需锁）
	rollup(rootNode)

	comp := &domain.Composition{
		SalvageProjectID: projectID,
		TotalBytes:       totalBytes.Load(),
		FileCount:        fileCount.Load(),
		DirCount:         dirCount.Load(),
		FileTypes:        buildFileTypes(extAgg, s.cfg.FileTypeTopN),
		TopDirs:          buildTopDirs(rootNode, s.cfg.TopDirsN),
		Tree:             buildTree(rootNode, s.cfg.TreeTopN),
		ScannedAt:        time.Now().UTC(),
	}
	if stopped.Load() {
		comp.Partial = true
		if r, ok := stopReason.Load().(string); ok {
			comp.StopReason = r
		}
	} else if depthTruncated.Load() {
		// 深度截断没有中断遍历（其余子树仍完整），但 size 是浅层近似，同样不可标完整
		comp.Partial = true
		comp.StopReason = "depth_truncated"
	}
	return comp, nil
}

// listdirRetry 带指数退避重试，应对 NAS 高并发瞬时拒绝。
func (s *CompositionScanner) listdirRetry(ctx context.Context, lister FSLister, path string) ([]FSEntry, error) {
	var lastErr error
	for attempt := 0; attempt <= s.cfg.MaxRetries; attempt++ {
		if attempt > 0 {
			backoff := time.Duration(50<<(attempt-1)) * time.Millisecond
			if backoff > time.Second {
				backoff = time.Second
			}
			select {
			case <-time.After(backoff):
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		entries, err := lister.Listdir(ctx, path)
		if err == nil {
			return entries, nil
		}
		lastErr = err
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
	}
	return nil, lastErr
}

// rollup 自底向上累加子树 size/file，写回每个节点的 total 字段。
func rollup(n *cnode) (int64, int64) {
	b, f := n.selfBytes, n.selfFiles
	for _, c := range n.children {
		cb, cf := rollup(c)
		b += cb
		f += cf
	}
	n.totalBytes = b
	n.totalFiles = f
	return b, f
}

// buildTree 把扫描期 cnode 转成展示用 domain.TreeNode，每层按 size 取 Top N。
func buildTree(n *cnode, topN int) *domain.TreeNode {
	out := &domain.TreeNode{
		Name:      n.name,
		RelPath:   n.relPath,
		SizeBytes: n.totalBytes,
		FileCount: n.totalFiles,
	}
	if len(n.children) == 0 {
		return out
	}
	sorted := make([]*cnode, len(n.children))
	copy(sorted, n.children)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].totalBytes > sorted[j].totalBytes })
	if len(sorted) > topN {
		sorted = sorted[:topN]
	}
	out.Children = make([]*domain.TreeNode, 0, len(sorted))
	for _, c := range sorted {
		out.Children = append(out.Children, buildTree(c, topN))
	}
	return out
}

// buildTopDirs 取根的一级子目录，按 size 降序取 Top N，并算万分位占比。
func buildTopDirs(root *cnode, topN int) []domain.DirStat {
	dirs := make([]*cnode, len(root.children))
	copy(dirs, root.children)
	sort.Slice(dirs, func(i, j int) bool { return dirs[i].totalBytes > dirs[j].totalBytes })
	if len(dirs) > topN {
		dirs = dirs[:topN]
	}
	out := make([]domain.DirStat, 0, len(dirs))
	for _, d := range dirs {
		out = append(out, domain.DirStat{
			RelPath:         d.relPath,
			SizeBytes:       d.totalBytes,
			FileCount:       d.totalFiles,
			SizeBasisPoints: basisPoints(d.totalBytes, root.totalBytes),
		})
	}
	return out
}

// buildFileTypes 把 ext 聚合排序输出；超过 topN 的尾部折叠进「(其他)」桶（不静默丢弃）。
func buildFileTypes(agg map[string]*extBucket, topN int) []domain.FileTypeBucket {
	all := make([]domain.FileTypeBucket, 0, len(agg))
	for ext, b := range agg {
		all = append(all, domain.FileTypeBucket{
			Ext:      ext,
			Category: categoryOf(ext),
			Bytes:    b.bytes,
			Count:    b.count,
		})
	}
	sort.Slice(all, func(i, j int) bool { return all[i].Bytes > all[j].Bytes })
	if len(all) <= topN {
		return all
	}

	head := all[:topN]
	var restBytes, restCount int64
	for _, b := range all[topN:] {
		restBytes += b.Bytes
		restCount += b.Count
	}
	return append(head, domain.FileTypeBucket{
		Ext:      otherFileType,
		Category: "other",
		Bytes:    restBytes,
		Count:    restCount,
	})
}

// basisPoints 计算 part 占 total 的万分位（0-10000），total<=0 时为 0。
func basisPoints(part, total int64) int {
	if total <= 0 {
		return 0
	}
	bp := part * 10000 / total
	if bp > 10000 {
		bp = 10000
	}
	if bp < 0 {
		bp = 0
	}
	return int(bp)
}

// joinRel 拼接相对路径；根的 relPath 为 "."，其直接子项 relPath 即名字本身。
func joinRel(parentRel, name string) string {
	if parentRel == "." || parentRel == "" {
		return name
	}
	return parentRel + "/" + name
}

// baseName 取路径最后一段（NAS 用正斜杠）。
func baseName(p string) string {
	p = strings.TrimRight(p, "/")
	if idx := strings.LastIndex(p, "/"); idx >= 0 {
		return p[idx+1:]
	}
	return p
}

// extOf 取小写扩展名（不含点）；无扩展名返回空串。
func extOf(name string) string {
	idx := strings.LastIndex(name, ".")
	if idx <= 0 || idx == len(name)-1 {
		return ""
	}
	return strings.ToLower(name[idx+1:])
}
