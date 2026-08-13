// Package archive (api) — View
//
// 职责: 统一表 SalvageJob ↔ archive 前端 DTO 的映射；payload.archive 三路径展开 + 创建入参构造。
// 场景: handler 各端点把 JobsRepo 行转成前端兼容形态，把 createJobRequest 转成 SalvageJobInsert。
// 可替换性: 纯结构体 + JSON 编解码，命名空间 key 集中此处，与 SQL 无耦合。
package archive

import (
	"encoding/json"
	"fmt"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// archivePayloadKey 是 salvage_jobs.payload 中 archive 私有载荷顶层 key（对齐 0016 命名空间）。
const archivePayloadKey = "archive"

// archivePayloadView 是 payload.archive 子载荷（与编排器侧结构对齐，仅取前端需要字段）。
type archivePayloadView struct {
	SourcePath   string  `json:"source_path"`
	TargetPath   *string `json:"target_path,omitempty"`
	ManifestPath *string `json:"manifest_path,omitempty"`
	ScanPassed   bool    `json:"scan_passed"`
}

// payloadEnvelopeView 仅关心 payload 顶层 archive 子键。
type payloadEnvelopeView struct {
	Archive archivePayloadView `json:"archive"`
}

// toArchiveJobView 把 SalvageJob 行映射为前端 DTO（payload.archive 三路径平铺）。
func toArchiveJobView(job *domain.SalvageJob) (*archiveJobView, error) {
	if job == nil {
		return nil, fmt.Errorf("archive job view: job is nil")
	}
	ap := archivePayloadView{}
	if len(job.Payload) > 0 {
		var env payloadEnvelopeView
		if err := json.Unmarshal(job.Payload, &env); err != nil {
			return nil, fmt.Errorf("decode archive payload: %w", err)
		}
		ap = env.Archive
	}
	return &archiveJobView{
		SalvageJob:   job,
		SourcePath:   ap.SourcePath,
		TargetPath:   ap.TargetPath,
		ManifestPath: ap.ManifestPath,
		ScanPassed:   ap.ScanPassed,
	}, nil
}

// buildMigrateInsert 把创建请求转成 migrate 行 INSERT 入参（payload.archive 命名空间）。
func buildMigrateInsert(body *createJobRequest) domain.SalvageJobInsert {
	projectID := body.SalvageProjectID
	env := payloadEnvelopeView{Archive: archivePayloadView{
		SourcePath:   body.SourcePath,
		TargetPath:   body.TargetPath,
		ManifestPath: body.ManifestPath,
		ScanPassed:   false,
	}}
	// marshal 仅对已知静态结构，失败概率为零；兜底空对象避免 NOT NULL 违例。
	raw, err := json.Marshal(env)
	if err != nil {
		raw = []byte(fmt.Sprintf(`{"%s":{}}`, archivePayloadKey))
	}
	return domain.SalvageJobInsert{
		Lane:             domain.JobLaneArchive,
		Kind:             domain.JobKindMigrate,
		SalvageProjectID: &projectID,
		TriggeredBy:      domain.ScanJobTriggerManual,
		UnitLabel:        domain.ArchiveJobUnitLabel,
		CreatedBy:        body.CreatedBy,
		Payload:          raw,
	}
}
