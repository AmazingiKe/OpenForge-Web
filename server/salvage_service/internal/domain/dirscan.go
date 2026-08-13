// Package domain — Scavenge 目录扫描模型（清扫重做·阶段一）
//
// 职责: 描述「目录级摘要扫描」的领域形态 —— 解耦归档项目，直接对任意文件夹路径扫描。
//
//	扫描会话复用 salvage_jobs(lane='scavenge', kind in 'shallow'/'deep')，
//	目标路径 / 深度沉在 payload.scavenge；产物按目录级存 salvage_scavenge_dirs。
//
// 场景: /api/scavenge/dir-scans 接口 DTO；DirScanner 出参；ScavengeDirsRepo 出入参。
// 可替换性: 纯数据结构 + 枚举；与旧文件级 ScavengeItem 模型并存（阶段三删旧）。
package domain

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// DirScanDepth 目录扫描深度模式（对齐 0018 CHECK 的 scavenge kind）。
type DirScanDepth string

const (
	DirScanDepthShallow DirScanDepth = "shallow" // 浅扫：目录结构 + 大小（不算扩展名构成）
	DirScanDepthDeep    DirScanDepth = "deep"    // 深扫：结构 + 大小 + 构成 + 时间
)

// Valid 判断深度模式是否合法。
func (d DirScanDepth) Valid() bool {
	return d == DirScanDepthShallow || d == DirScanDepthDeep
}

// AsKind 把深度模式映射成 salvage_jobs 的 kind（lane='scavenge' 下 shallow/deep 即 kind）。
func (d DirScanDepth) AsKind() JobKind {
	return JobKind(d)
}

// DirScanUnitLabel 目录扫描以「目录数」作为进度量化单位。
const DirScanUnitLabel = "dirs"

// DirScanPayload 是目录扫描在 salvage_jobs.payload.scavenge 子键的形态。
type DirScanPayload struct {
	RootPath string       `json:"root_path"`
	Depth    DirScanDepth `json:"depth"`
}

// ExtStat 是单个扩展名的聚合（深扫构成用）。
type ExtStat struct {
	Bytes int64 `json:"bytes"`
	Count int64 `json:"count"`
}

// DirNode 对应 salvage_scavenge_dirs 一行：一个目录的摘要（颗粒度到目录，不到文件）。
type DirNode struct {
	ID         uuid.UUID `json:"id"`
	ScanID     uuid.UUID `json:"scan_id"`
	Path       string    `json:"path"`
	ParentPath *string   `json:"parent_path,omitempty"`
	Name       string    `json:"name"`
	Depth      int       `json:"depth"`

	SizeBytes int64 `json:"size_bytes"` // 含子树
	FileCount int64 `json:"file_count"` // 含子树

	// 扩展名构成（深扫填；浅扫为空 map）；键 = 小写扩展名（不含点），"" = 无扩展名
	ExtComposition map[string]ExtStat `json:"ext_composition"`

	ModifiedAt       *time.Time `json:"modified_at,omitempty"`
	LatestChildMtime *time.Time `json:"latest_child_mtime,omitempty"`
	CreatedAtFS      *time.Time `json:"created_at_fs,omitempty"`

	CreatedAt time.Time `json:"created_at"`
}

// MarshalExtComposition 把构成序列化为 jsonb 入库值（nil → 空对象）。
func (n *DirNode) MarshalExtComposition() ([]byte, error) {
	if n.ExtComposition == nil {
		return []byte("{}"), nil
	}
	return json.Marshal(n.ExtComposition)
}

// ---------------------------------------------------------------------
// 清扫删除（阶段二）：在扫描结果上对目录执行删除
// ---------------------------------------------------------------------

// DeleteMode 删除方式 / 目标选取策略。
//
// trash/permanent 是「执行落地方式」（软删进回收站 / 永久物理删除）；
// rule/smart 是「目标选取策略」（按规则 / 智能识别在扫描结果集内自动算 targets），
// 选出的目标最终仍按各自请求携带的落地方式（trash 或 permanent）执行删除。
type DeleteMode string

const (
	DeleteModeTrash     DeleteMode = "trash"     // 软删：移动到扫描盘自管 .trash（可恢复）
	DeleteModePermanent DeleteMode = "permanent" // 永久删：os.RemoveAll（不可恢复）
	DeleteModeRule      DeleteMode = "rule"      // 规则删：按 rule_spec（名/大小/时间）在结果集内算 targets
	DeleteModeSmart     DeleteMode = "smart"     // 智能删：识别版本号目录 + 缓存目录名表，自动生成候选
)

// Valid 判断删除方式是否合法。
func (m DeleteMode) Valid() bool {
	if m == DeleteModeTrash || m == DeleteModePermanent {
		return true
	}
	if m == DeleteModeRule || m == DeleteModeSmart {
		return true
	}
	return false
}

// IsSelector 判断该 mode 是否为「目标选取策略」（需在结果集内自动算 targets）。
func (m DeleteMode) IsSelector() bool {
	return m == DeleteModeRule || m == DeleteModeSmart
}

// Landing 把选取策略落到实际删除执行方式：rule/smart 选出的目标默认走软删（可恢复，最稳）。
// trash/permanent 自身即落地方式，原样返回。
func (m DeleteMode) Landing() DeleteMode {
	if m.IsSelector() {
		return DeleteModeTrash
	}
	return m
}

// JobKindScavengeDelete 是 scavenge lane 下的删除任务 kind（对齐 0019 CHECK）。
const JobKindScavengeDelete JobKind = "delete"

// DirDeleteUnitLabel 删除以「目录数」作为进度量化单位。
const DirDeleteUnitLabel = "dirs"

// TrashDirName 各扫描盘自管回收站目录名（位于扫描根下，同卷 rename）。
const TrashDirName = ".salvage_trash"

// DirDeletePayload 是删除任务在 salvage_jobs.payload.scavenge_delete 子键的形态。
type DirDeletePayload struct {
	ScanID   uuid.UUID  `json:"scan_id"`   // 关联的扫描会话（目标路径合法性以其结果集为准）
	RootPath string     `json:"root_path"` // 扫描根（= 删除白名单边界）
	Mode     DeleteMode `json:"mode"`
	Targets  []string   `json:"targets"` // 待删目录绝对路径
}

// DirDeleteResult 单个目标的删除结果（落 payload，供前端/审计回看）。
type DirDeleteResult struct {
	Path      string  `json:"path"`
	Ok        bool    `json:"ok"`
	SizeBytes int64   `json:"size_bytes"`           // 删除前体量（来自扫描结果）
	Error     *string `json:"error,omitempty"`      // 失败原因（被护栏拒绝 / IO 失败）
	TrashPath *string `json:"trash_path,omitempty"` // 软删落点（trash 模式成功时）
}

// ---------------------------------------------------------------------
// 规则 / 智能删除（阶段三）：在扫描结果集内自动选取删除目标（matcher 纯函数在 selector.go）
// ---------------------------------------------------------------------

// RuleSpec 是规则删除的匹配条件；多条件同时给出按「与」组合（全命中才入选）。
// 各字段零值表示「该维度不约束」；至少需给一条，否则视为非法规则。
type RuleSpec struct {
	NamePattern  *string `json:"name_pattern,omitempty"`   // 目录名正则（Go regexp 语法）
	MinSizeBytes *int64  `json:"min_size_bytes,omitempty"` // 子树体量下限（含）
	MaxSizeBytes *int64  `json:"max_size_bytes,omitempty"` // 子树体量上限（含）
	IdleDays     *int    `json:"idle_days,omitempty"`      // 最新活动时间早于「now - N 天」（mtime 窗）
}

// HasAnyCondition 判断规则是否至少约束了一个维度（防空规则全选）。
func (s RuleSpec) HasAnyCondition() bool {
	if s.NamePattern != nil && *s.NamePattern != "" {
		return true
	}
	if s.MinSizeBytes != nil || s.MaxSizeBytes != nil {
		return true
	}
	if s.IdleDays != nil {
		return true
	}
	return false
}

// SmartCacheDirNames 是智能删除识别的「缓存/临时」目录名表（小写比较，集中唯一定义）。
// 命中其一即视为可回收候选；与版本号目录正则共同构成智能候选集。
var SmartCacheDirNames = map[string]struct{}{
	"node_modules":  {},
	".cache":        {},
	"cache":         {},
	"temp":          {},
	"tmp":           {},
	"__pycache__":   {},
	".pytest_cache": {},
	".gradle":       {},
	".next":         {},
	".nuxt":         {},
	"dist":          {},
	"build":         {},
	".venv":         {},
	"venv":          {},
}

// SmartVersionDirPattern 是智能删除识别「版本号目录」的正则（如 v1.2.3 / 1.0 / 2024.06）。
// 集中唯一定义，selector.go 编译为 *regexp.Regexp 复用。
const SmartVersionDirPattern = `^v?\d+(\.\d+){1,}([._-].+)?$`

// ---------------------------------------------------------------------
// 目录迁移 / 扫描对齐（阶段三）：把目录搬到目标根（同卷 rename / 跨卷 copy）
// ---------------------------------------------------------------------

// JobKindDirMigrate 是 scavenge lane 下的目录迁移任务 kind（对齐 0021 CHECK，区别于 archive 的 migrate）。
const JobKindDirMigrate JobKind = "dir_migrate"

// JobKindAlign 是 scavenge lane 下的扫描对齐任务 kind（对齐 0021 CHECK）。
const JobKindAlign JobKind = "align"

// DirMigrateUnitLabel 迁移以「目录数」作为进度量化单位。
const DirMigrateUnitLabel = "dirs"

// DirMigrateSource 是一条待迁移目录：源绝对路径 + 来源体量（来自扫描结果，留底）。
type DirMigrateSource struct {
	Path      string `json:"path"`
	SizeBytes int64  `json:"size_bytes"`
}

// DirMigratePayload 是迁移 / 对齐任务在 salvage_jobs.payload.scavenge_migrate 子键的形态。
type DirMigratePayload struct {
	ScanID      uuid.UUID          `json:"scan_id"`                // 关联扫描会话（dir_migrate 的目标合法性边界）
	RootPath    string             `json:"root_path"`              // 扫描根（dir_migrate 的来源边界）
	TargetRoot  string             `json:"target_root"`            // 迁入根（须为已存在目录）
	Kind        JobKind            `json:"kind"`                   // dir_migrate | align
	ProjectID   *uuid.UUID         `json:"project_id,omitempty"`   // align 反查到的活动项目（dir_migrate 为空）
	ProjectPath string             `json:"project_path,omitempty"` // align 的源根（活动项目路径；dir_migrate 为空）
	Sources     []DirMigrateSource `json:"sources"`                // 待迁源目录集
}

// DirMigrateResult 单个目标的迁移结果（落 payload，供前端/审计回看）。
type DirMigrateResult struct {
	Source    string  `json:"source"`
	Dest      string  `json:"dest"`
	Ok        bool    `json:"ok"`
	SizeBytes int64   `json:"size_bytes"`
	CrossVol  bool    `json:"cross_vol"`       // 是否跨卷退化为递归 copy
	Error     *string `json:"error,omitempty"` // 失败原因（护栏拒绝 / IO 失败；失败不回滚）
}
