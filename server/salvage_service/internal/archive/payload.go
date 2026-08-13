// Package archive — Payload
//
// 职责: archive lane 私有字段在 salvage_jobs.payload.archive 命名空间下的编解码。
//       统一 SalvageJob.Payload（JSONB）的读出（解码子载荷）与写入补丁（MergePayload patch）构造。
// 场景: Orchestrator 读 source/target/manifest/scan_passed；写 target_path/manifest_path 回库。
// 可替换性: 纯结构体 + JSON 编解码，与 SQL 无耦合；命名空间常量集中于此防散落。
package archive

import (
	"encoding/json"
	"fmt"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// archivePayloadKey 是 salvage_jobs.payload 中 archive 私有载荷的顶层 key（对齐 0016 命名空间）。
const archivePayloadKey = "archive"

// archivePayload 是 payload.archive 子载荷结构（核心契约 2）。
// migrate 行用 source/target/manifest/scan_passed；source_delete 行用 source_path + archive_job_id。
type archivePayload struct {
	SourcePath    string  `json:"source_path"`
	TargetPath    *string `json:"target_path,omitempty"`
	ManifestPath  *string `json:"manifest_path,omitempty"`
	ScanPassed    bool    `json:"scan_passed"`
	ArchiveJobID  *string `json:"archive_job_id,omitempty"`
}

// payloadEnvelope 是 payload 顶层信封，仅关心 archive 子键（其他 lane 子键不触碰）。
type payloadEnvelope struct {
	Archive archivePayload `json:"archive"`
}

// decodeArchivePayload 从 SalvageJob.Payload 解出 archive 子载荷。
// payload 为空时返回零值结构（调用方据字段缺省自行判定）。
func decodeArchivePayload(job *domain.SalvageJob) (*archivePayload, error) {
	if job == nil {
		return nil, fmt.Errorf("decode archive payload: job is nil")
	}
	if len(job.Payload) == 0 {
		return &archivePayload{}, nil
	}
	var env payloadEnvelope
	if err := json.Unmarshal(job.Payload, &env); err != nil {
		return nil, fmt.Errorf("decode archive payload: %w", err)
	}
	return &env.Archive, nil
}

// newMigratePayload 构造 migrate 行 INSERT 的初始 payload（命名空间 archive）。
func newMigratePayload(sourcePath string, targetPath, manifestPath *string) (json.RawMessage, error) {
	env := payloadEnvelope{Archive: archivePayload{
		SourcePath:   sourcePath,
		TargetPath:   targetPath,
		ManifestPath: manifestPath,
		ScanPassed:   false,
	}}
	raw, err := json.Marshal(env)
	if err != nil {
		return nil, fmt.Errorf("marshal migrate payload: %w", err)
	}
	return raw, nil
}

// newSourceDeletePayload 构造 source_delete 行 INSERT 的初始 payload（回指母行 archive_job_id）。
func newSourceDeletePayload(sourcePath, archiveJobID string) (json.RawMessage, error) {
	env := payloadEnvelope{Archive: archivePayload{
		SourcePath:   sourcePath,
		ArchiveJobID: &archiveJobID,
	}}
	raw, err := json.Marshal(env)
	if err != nil {
		return nil, fmt.Errorf("marshal source_delete payload: %w", err)
	}
	return raw, nil
}

// targetPathPatch 构造仅含 target_path 的 MergePayload 补丁（其余子键不动）。
func targetPathPatch(targetPath string) (json.RawMessage, error) {
	patch := map[string]any{archivePayloadKey: map[string]any{"target_path": targetPath}}
	raw, err := json.Marshal(patch)
	if err != nil {
		return nil, fmt.Errorf("marshal target_path patch: %w", err)
	}
	return raw, nil
}

// manifestPatch 构造含 manifest_path + scan_passed 的 MergePayload 补丁。
func manifestPatch(manifestPath string, scanPassed bool) (json.RawMessage, error) {
	patch := map[string]any{archivePayloadKey: map[string]any{
		"manifest_path": manifestPath,
		"scan_passed":   scanPassed,
	}}
	raw, err := json.Marshal(patch)
	if err != nil {
		return nil, fmt.Errorf("marshal manifest patch: %w", err)
	}
	return raw, nil
}
