// Package domain — 非项目名称黑名单模型
//
// 职责: 定义 ExcludedName（手动登记的「肯定不是项目」的文件夹名）。
// 场景: 配置 API 出入参、indexer 扫描过滤、projects 列表过滤。
// 可替换性: 纯数据结构。
package domain

import (
	"time"

	"github.com/google/uuid"
)

// ExcludedName 对应 salvage_excluded_names 表一行。
type ExcludedName struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`             // 原始文件夹名（展示用）
	Reason    *string   `json:"reason,omitempty"` // 备注：为什么不是项目
	Enabled   bool      `json:"enabled"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}
