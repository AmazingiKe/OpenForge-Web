// Package domain — Active Roots / Archive Targets / Settings KV
//
// 职责: 描述运行时可配置的两类目录根 + 通用 KV 设置。
// 场景: /api/v1/active-roots、/api/v1/archive-targets、Indexer / Archive 编排器读取。
// 可替换性: 纯数据结构；任意 ORM / sqlc 可替换。
package domain

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// ActiveRoot 对应 salvage_active_roots 表。
type ActiveRoot struct {
	ID              uuid.UUID  `json:"id"`
	Path            string     `json:"path"`
	Label           *string    `json:"label,omitempty"`
	Enabled         bool       `json:"enabled"`
	IncludeChildren bool       `json:"include_children"` // true: 把 Path 下一级目录各自视为独立 active root
	LastSeenAt      *time.Time `json:"last_seen_at,omitempty"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

// ArchiveTarget 对应 salvage_archive_targets 表。
type ArchiveTarget struct {
	ID              uuid.UUID  `json:"id"`
	Path            string     `json:"path"`
	Label           *string    `json:"label,omitempty"`
	Enabled         bool       `json:"enabled"`
	IncludeChildren bool       `json:"include_children"` // true: 该目标的消费方应按一级子目录展开（消费逻辑后续接入）
	IsDefault       bool       `json:"is_default"`
	LastSeenAt      *time.Time `json:"last_seen_at,omitempty"`
	DeletedAt       *time.Time `json:"deleted_at,omitempty"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

// Setting 对应 salvage_settings 表（通用 KV）。
type Setting struct {
	Key         string          `json:"key"`
	Value       json.RawMessage `json:"value"`
	Description *string         `json:"description,omitempty"`
	UpdatedAt   time.Time       `json:"updated_at"`
	UpdatedBy   *string         `json:"updated_by,omitempty"`
}

// 设置 key 常量
const (
	SettingKeyPrimaryActiveRootID = "primary_active_root_id"

	// 业务可配置 KV（与 migration 0007 预置一致）
	// 注：项目识别现由「手动扫描 + salvage_excluded_names 黑名单」接管，
	// 原 project_pattern_regex / whitelist / blacklist 三键已废弃（种子行保留惰性）
	SettingKeyStatusThresholds     = "status_thresholds"
	SettingKeyArchiveRetentionDays = "archive_retention_days"
	SettingKeyScanDefaultMode      = "scan_default_mode"
	SettingKeyTopDirsSampleCount   = "top_dirs_sample_count"
	SettingKeyProtectBlocksArchive = "protect_blocks_archive"
	SettingKeyScanBudgets          = "scan_budgets"
)

// 扫描预算默认值（settings 表种子与运行时兜底共用同一份，禁止两处漂移）
const (
	DefaultCompositionWalkBudgetSec   = 600    // 构成扫描单项目遍历总预算
	DefaultCompositionMaxRPC          = 200000 // 构成扫描 listdir 调用硬上限
	DefaultIndexerPerProjectBudgetSec = 120    // 快速扫描单项目体积测量预算
)

// ScanBudgets 是 scan_budgets 设置项的 value 结构（对齐 salvage_settings.scan_budgets）。
type ScanBudgets struct {
	CompositionWalkBudgetSec   int `json:"composition_walk_budget_sec"`
	CompositionMaxRPC          int `json:"composition_max_rpc"`
	IndexerPerProjectBudgetSec int `json:"indexer_per_project_budget_sec"`
}

// WithDefaults 把非法/零值字段填默认值（用户误存 0 或负数时兜底）。
func (b ScanBudgets) WithDefaults() ScanBudgets {
	out := b
	if out.CompositionWalkBudgetSec <= 0 {
		out.CompositionWalkBudgetSec = DefaultCompositionWalkBudgetSec
	}
	if out.CompositionMaxRPC <= 0 {
		out.CompositionMaxRPC = DefaultCompositionMaxRPC
	}
	if out.IndexerPerProjectBudgetSec <= 0 {
		out.IndexerPerProjectBudgetSec = DefaultIndexerPerProjectBudgetSec
	}
	return out
}
