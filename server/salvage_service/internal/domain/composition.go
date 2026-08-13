// Package domain — 项目构成模型
//
// 职责: 定义「项目构成」扫描结果的数据结构（文件类型分布 / Top N 子目录 / 目录树 / size 曲线）。
// 场景: 构成扫描器产出、Repository 读写、雷达详情 API 出参、SSE 进度载荷。
// 可替换性: 纯数据结构；与扫描算法（radar.CompositionScanner）解耦。
package domain

import (
	"time"

	"github.com/google/uuid"
)

// FileTypeBucket 是单一文件类型（按扩展名）的聚合，供前端饼/玫瑰图分组。
type FileTypeBucket struct {
	Ext      string `json:"ext"`      // 小写扩展名，不含点；"" 表示无扩展名
	Category string `json:"category"` // 归类大类（image/video/cache/...），供二级聚合
	Bytes    int64  `json:"bytes"`
	Count    int64  `json:"count"`
}

// DirStat 是 Top N 子目录占比快照（对应 salvage_project_dir_stats 表一行）。
type DirStat struct {
	RelPath         string `json:"rel_path"`           // 相对项目根的子目录路径
	SizeBytes       int64  `json:"size_bytes"`
	FileCount       int64  `json:"file_count"`
	SizeBasisPoints int    `json:"size_basis_points"` // 占项目总 size 的万分位（0-10000，避免浮点）
}

// TreeNode 是目录树快照节点（限深，仅供详情可视化下钻）。
// SizeBytes/FileCount 含该节点子树全部内容（包括超过展示深度的部分）。
type TreeNode struct {
	Name      string      `json:"name"`
	RelPath   string      `json:"rel_path"`
	SizeBytes int64       `json:"size_bytes"`
	FileCount int64       `json:"file_count"`
	Children  []*TreeNode `json:"children,omitempty"`
}

// SizeHistoryPoint 是 size 时间序列的一个采样点（对应 salvage_project_size_history 一行）。
type SizeHistoryPoint struct {
	SizeBytes  int64     `json:"size_bytes"`
	FileCount  int64     `json:"file_count"`
	CapturedAt time.Time `json:"captured_at"`
}

// Composition 是单项目一次构成扫描的完整结果。
//
// 持久化拆分：FileTypes/Tree 落主表 JSONB，TopDirs 落 dir_stats 表，
// 总量另追加一条 size_history。GetComposition 时再聚合回这个结构。
type Composition struct {
	SalvageProjectID uuid.UUID        `json:"salvage_project_id"`
	TotalBytes       int64            `json:"total_bytes"`
	FileCount        int64            `json:"file_count"`
	DirCount         int64            `json:"dir_count"`
	FileTypes        []FileTypeBucket `json:"file_types"`
	TopDirs          []DirStat        `json:"top_dirs"`
	Tree             *TreeNode        `json:"tree,omitempty"`
	Partial          bool             `json:"partial"`     // 触发安全阀（预算/深度）提前中止
	StopReason       string           `json:"stop_reason"` // partial 时填原因
	ScannedAt        time.Time        `json:"scanned_at"`
}
