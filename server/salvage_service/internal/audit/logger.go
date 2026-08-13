// Package audit 封装审计日志的语义化写入。
//
// 职责: 把 AuditLogRepo 包成事件语义 API（LogJobCreated / LogLockAcquired / ...）。
// 场景: 业务流程关键节点调用；DB 写失败不阻塞业务（仅 slog.Warn）。
// 可替换性: 内部依赖 AuditLogRepo；可替换为 channel + 异步 worker。
package audit

import (
	"context"
	"encoding/json"
	"log/slog"

	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// 事件类型常量（禁止散落到调用处的字面量）
const (
	EventJobCreated    = "job_created"
	EventLockAcquired  = "lock_acquired"
	EventLockReleased  = "lock_released"
	EventScanCreated   = "scan_created"
	EventStatusChanged = "status_changed"

	// 强制操作事件（追责日志，永久保留）
	EventForceScan        = "force_scan"         // 强制重新扫描（unlink scan.lock.json）
	EventForceArchive     = "force_archive"      // 强制归档（覆盖保护标记）
	EventForceReleaseLock = "force_release_lock" // 强制释放归档/清扫锁
	EventOrphanCleanup    = "orphan_cleanup"     // 游离项目清理（DELETE DB 孤儿）
	EventProtectSet       = "protect_set"        // 打上保护标记
	EventProtectUnset     = "protect_unset"      // 取消保护标记
	EventSettingsChanged  = "settings_changed"   // 设置变更
	EventScavengeDelete   = "scavenge_delete"    // 清扫删除（软删/永久删；追责永久保留）
	EventScavengeMigrate  = "scavenge_migrate"   // 清扫迁移 / 扫描对齐（目录搬运；追责永久保留）
	EventManualLock       = "manual_lock"        // 项目手动强制锁定（manual lane）
	EventManualUnlock     = "manual_unlock"      // 项目手动解锁
)

// Logger 是语义化审计入口。
type Logger struct {
	repo *repository.AuditLogRepo
}

// New 注入仓储构造日志器。
func New(repo *repository.AuditLogRepo) *Logger {
	return &Logger{repo: repo}
}

// LogJobCreated 记录归档/扫描任务创建事件。
func (l *Logger) LogJobCreated(ctx context.Context, lane domain.AuditLane, projectID, jobID uuid.UUID, payload any) {
	l.append(ctx, &domain.AuditEvent{
		Lane:             &lane,
		EventType:        EventJobCreated,
		SalvageProjectID: &projectID,
		RelatedID:        &jobID,
		Payload:          encodePayload(payload),
	})
}

// LogLockAcquired 记录互斥锁获取事件。
func (l *Logger) LogLockAcquired(ctx context.Context, projectID, lockID uuid.UUID, lane domain.LockLane) {
	auditLane := mapLockLaneToAudit(lane)
	l.append(ctx, &domain.AuditEvent{
		Lane:             &auditLane,
		EventType:        EventLockAcquired,
		SalvageProjectID: &projectID,
		RelatedID:        &lockID,
		Payload:          encodePayload(map[string]string{"lane": string(lane)}),
	})
}

func (l *Logger) append(ctx context.Context, e *domain.AuditEvent) {
	if err := l.repo.Append(ctx, e); err != nil {
		slog.Warn("append audit event failed", "event_type", e.EventType, "err", err)
	}
}

// AppendGeneric 暴露给业务 lane（radar/scavenge/archive）写自定义事件类型。
// 仅做转发；失败仅 slog.Warn，不阻塞业务。
func (l *Logger) AppendGeneric(ctx context.Context, e *domain.AuditEvent) {
	l.append(ctx, e)
}

// LogForceAction 记录所有"强制类"操作（强制扫描/归档/释放锁/孤儿清理）。
//
// 职责: 把追责必备的 actor + reason + 目标 + payload 一次性写入审计日志。
// 场景: API 层在执行强制操作前调用，确保操作可追溯。
// 可替换性: payload 自由扩展（IP / user-agent / 业务上下文），不动 schema。
func (l *Logger) LogForceAction(ctx context.Context, eventType string, actor string, projectID *uuid.UUID, reason string, extra map[string]any) {
	lane := domain.AuditLaneSystem
	payload := map[string]any{"reason": reason}
	for k, v := range extra {
		payload[k] = v
	}
	e := &domain.AuditEvent{
		Lane:      &lane,
		EventType: eventType,
		Actor:     &actor,
		Payload:   encodePayload(payload),
	}
	if projectID != nil {
		e.SalvageProjectID = projectID
	}
	l.append(ctx, e)
}

// ScavengeDeleteSummary 是单次清扫删除批次的审计摘要（调用方填好后传入）。
type ScavengeDeleteSummary struct {
	Mode       string
	OkCount    int64
	FailCount  int64
	FreedBytes int64
	Cancelled  bool
	Results    []map[string]any // 逐目标明细：path / ok / size_bytes / error? / trash_path?
}

// LogScavengeDelete 记录一次清扫删除（软删/永久删）；高危操作，追责永久保留。
//
// 职责: 把 actor + 删除模式 + 边界(scan/root) + 成功失败分布 + 逐目标明细一次性写审计。
// 场景: dirscan.Deleter 批次结束（或被取消）时调用。
func (l *Logger) LogScavengeDelete(ctx context.Context, actor string, jobID uuid.UUID, p domain.DirDeletePayload, sum ScavengeDeleteSummary) {
	lane := domain.AuditLaneScavenge
	payload := map[string]any{
		"scan_id":     p.ScanID.String(),
		"root_path":   p.RootPath,
		"mode":        sum.Mode,
		"ok_count":    sum.OkCount,
		"fail_count":  sum.FailCount,
		"freed_bytes": sum.FreedBytes,
		"cancelled":   sum.Cancelled,
		"results":     sum.Results,
	}
	e := &domain.AuditEvent{
		Lane:      &lane,
		EventType: EventScavengeDelete,
		RelatedID: &jobID,
		Payload:   encodePayload(payload),
	}
	if actor != "" {
		e.Actor = &actor
	}
	l.append(ctx, e)
}

// ScavengeMigrateSummary 是单次清扫迁移 / 对齐批次的审计摘要（调用方填好后传入）。
type ScavengeMigrateSummary struct {
	Kind       string // dir_migrate | align
	TargetRoot string
	OkCount    int64
	FailCount  int64
	MovedBytes int64
	Cancelled  bool
	Results    []map[string]any // 逐目标明细：source / dest / ok / size_bytes / cross_vol / error?
}

// LogScavengeMigrate 记录一次清扫迁移 / 扫描对齐；高危搬运操作，追责永久保留。
//
// 职责: 把 actor + kind + 目标根 + 边界(scan/root) + 成功失败分布 + 逐目标明细一次性写审计。
// 场景: dirscan.Service.runMigrate 批次结束（或被取消）时调用。
func (l *Logger) LogScavengeMigrate(ctx context.Context, actor string, jobID uuid.UUID, p domain.DirMigratePayload, sum ScavengeMigrateSummary) {
	lane := domain.AuditLaneScavenge
	payload := map[string]any{
		"scan_id":     p.ScanID.String(),
		"root_path":   p.RootPath,
		"target_root": sum.TargetRoot,
		"kind":        sum.Kind,
		"ok_count":    sum.OkCount,
		"fail_count":  sum.FailCount,
		"moved_bytes": sum.MovedBytes,
		"cancelled":   sum.Cancelled,
		"results":     sum.Results,
	}
	if p.ProjectID != nil {
		payload["project_id"] = p.ProjectID.String()
	}
	e := &domain.AuditEvent{
		Lane:      &lane,
		EventType: EventScavengeMigrate,
		RelatedID: &jobID,
		Payload:   encodePayload(payload),
	}
	if actor != "" {
		e.Actor = &actor
	}
	l.append(ctx, e)
}

func encodePayload(v any) json.RawMessage {
	if v == nil {
		return json.RawMessage("{}")
	}
	raw, err := json.Marshal(v)
	if err != nil {
		slog.Warn("encode audit payload failed", "err", err)
		return json.RawMessage("{}")
	}
	return raw
}

func mapLockLaneToAudit(lane domain.LockLane) domain.AuditLane {
	if lane == domain.LockLaneArchive {
		return domain.AuditLaneArchive
	}
	return domain.AuditLaneScavenge
}
