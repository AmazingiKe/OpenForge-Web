// Package archive 暴露 Archive lane HTTP 端点（项目级整体归档）。
//
// 职责: List / Get / Create / Cancel / DeleteSource / Manifest 6 个端点；统一表 JobsRepo + 编排器联动。
// 场景: 前端归档管理页（Dashboard / History / JobDetail / 清源人工确认）。
// 可替换性: 依赖 JobsRepo + archive.Orchestrator；后者注入接口可替换。
package archive

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/archive"
	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// archiveJobView 是归档任务对前端的响应形态：统一表 SalvageJob 平铺 + payload.archive 三路径展开。
// 前端字段名保持兼容（source_path/target_path/manifest_path/scan_passed），前端批会另行对齐。
type archiveJobView struct {
	*domain.SalvageJob
	SourcePath   string  `json:"source_path"`
	TargetPath   *string `json:"target_path,omitempty"`
	ManifestPath *string `json:"manifest_path,omitempty"`
	ScanPassed   bool    `json:"scan_passed"`
}

// jobsResponse 是 GET /api/archive/jobs 的响应包络。
type jobsResponse struct {
	Items []*archiveJobView `json:"items"`
	Total int               `json:"total"`
}

// createJobRequest 是 POST /api/archive/jobs 的请求体。
// target_root: 前端选定的归档根（可选）；最终 target_path 命名规则由后端唯一掌握。
type createJobRequest struct {
	SalvageProjectID uuid.UUID `json:"salvage_project_id"`
	SourcePath       string    `json:"source_path"`
	TargetPath       *string   `json:"target_path,omitempty"`
	TargetRoot       *string   `json:"target_root,omitempty"`
	ManifestPath     *string   `json:"manifest_path,omitempty"`
	CreatedBy        *string   `json:"created_by,omitempty"`
}

// deleteSourceRequest 是 POST /api/archive/jobs/{id}/delete-source 的请求体。
type deleteSourceRequest struct {
	ConfirmName string `json:"confirm_name"`
}

// Handler 持有 JobsRepo 和 Orchestrator。
type Handler struct {
	repo *repository.JobsRepo
	orch *archive.Orchestrator
}

// NewHandler 注入仓储 + 编排器构造 handler。
// orch 允许为 nil（兼容仅 List/Get 的只读模式），Create 时会拒绝写入。
func NewHandler(repo *repository.JobsRepo, orch *archive.Orchestrator) *Handler {
	return &Handler{repo: repo, orch: orch}
}

// Routes 注册 Archive lane 子路由（挂载点：/api/archive）。
func (h *Handler) Routes() http.Handler {
	r := chi.NewRouter()
	r.Get("/jobs", h.listJobs)
	r.Post("/jobs", h.createJob)
	r.Get("/jobs/{job_id}", h.getJob)
	r.Post("/jobs/{job_id}/cancel", h.cancelJob)
	r.Post("/jobs/{job_id}/delete-source", h.deleteSource)
	r.Get("/jobs/{job_id}/manifest", h.getManifest)
	return r
}

func (h *Handler) listJobs(w http.ResponseWriter, r *http.Request) {
	filter := parseJobListFilter(r)
	items, err := h.repo.List(r.Context(), filter)
	if err != nil {
		slog.Error("list archive jobs failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
		return
	}
	views := make([]*archiveJobView, 0, len(items))
	for _, job := range items {
		view, verr := toArchiveJobView(job)
		if verr != nil {
			slog.Error("decode archive job view failed", "err", verr, "id", job.ID)
			writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
			return
		}
		views = append(views, view)
	}
	writeJSON(w, http.StatusOK, jobsResponse{Items: views, Total: len(views)})
}

func (h *Handler) getJob(w http.ResponseWriter, r *http.Request) {
	id, ok := parseJobID(w, r)
	if !ok {
		return
	}
	job, err := h.repo.Get(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, errBody("job not found"))
		return
	}
	if err != nil {
		slog.Error("get archive job failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
		return
	}
	view, verr := toArchiveJobView(job)
	if verr != nil {
		slog.Error("decode archive job view failed", "err", verr, "id", id)
		writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
		return
	}
	writeJSON(w, http.StatusOK, view)
}

func (h *Handler) createJob(w http.ResponseWriter, r *http.Request) {
	var body createJobRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, errBody("invalid request body"))
		return
	}
	if body.SalvageProjectID == uuid.Nil || body.SourcePath == "" {
		writeJSON(w, http.StatusBadRequest, errBody("salvage_project_id and source_path are required"))
		return
	}

	// 手动锁前置拦截：锁定项目禁止发起归档（建 job 前拦截，避免孤儿行）
	if h.orch != nil {
		if lockErr := h.orch.EnsureNotManuallyLocked(r.Context(), body.SalvageProjectID); lockErr != nil {
			if errors.Is(lockErr, archive.ErrManuallyLocked) {
				writeJSON(w, http.StatusConflict, errBody("project is manually locked"))
				return
			}
			slog.Error("check manual lock failed", "err", lockErr)
			writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
			return
		}
	}

	created, err := h.repo.Insert(r.Context(), buildMigrateInsert(&body))
	if err != nil {
		slog.Error("create archive job failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
		return
	}

	// 异步起 orchestrator（若注入）
	if h.orch != nil {
		opts := archive.SubmitOptions{}
		if body.TargetRoot != nil {
			opts.TargetRoot = *body.TargetRoot
		}
		if err := h.orch.Submit(r.Context(), created, opts); err != nil {
			if errors.Is(err, archive.ErrNoTargetRoot) {
				writeJSON(w, http.StatusBadRequest, errBody("target_root is required (no default archive root configured)"))
				return
			}
			slog.Error("submit archive job failed", "err", err, "id", created.ID)
			writeJSON(w, http.StatusInternalServerError, errBody("submit failed: "+err.Error()))
			return
		}
	}
	view, verr := toArchiveJobView(created)
	if verr != nil {
		slog.Error("decode archive job view failed", "err", verr, "id", created.ID)
		writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
		return
	}
	writeJSON(w, http.StatusCreated, view)
}

func (h *Handler) cancelJob(w http.ResponseWriter, r *http.Request) {
	if h.orch == nil {
		writeJSON(w, http.StatusServiceUnavailable, errBody("orchestrator not configured"))
		return
	}
	id, ok := parseJobID(w, r)
	if !ok {
		return
	}
	err := h.orch.Cancel(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, errBody("job not found"))
		return
	}
	if errors.Is(err, archive.ErrJobNotCancellable) {
		writeJSON(w, http.StatusConflict, errBody("job not in cancellable state"))
		return
	}
	if err != nil {
		slog.Error("cancel archive job failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"status": "cancelling"})
}

func (h *Handler) deleteSource(w http.ResponseWriter, r *http.Request) {
	if h.orch == nil {
		writeJSON(w, http.StatusServiceUnavailable, errBody("orchestrator not configured"))
		return
	}
	id, ok := parseJobID(w, r)
	if !ok {
		return
	}
	var body deleteSourceRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, errBody("invalid request body"))
		return
	}
	err := h.orch.DeleteSource(r.Context(), id, body.ConfirmName)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, errBody("job not found"))
		return
	}
	if errors.Is(err, archive.ErrJobNotArchived) {
		writeJSON(w, http.StatusConflict, errBody("job is not in archived state"))
		return
	}
	if errors.Is(err, archive.ErrConfirmNameMismatch) {
		writeJSON(w, http.StatusBadRequest, errBody("confirm_name mismatch"))
		return
	}
	if errors.Is(err, archive.ErrManifestMissing) {
		writeJSON(w, http.StatusConflict, errBody("manifest missing or unreadable; source deletion refused"))
		return
	}
	if errors.Is(err, archive.ErrManuallyLocked) {
		writeJSON(w, http.StatusConflict, errBody("project is manually locked"))
		return
	}
	if err != nil {
		slog.Error("delete archive source failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
		return
	}
	// 实际删除异步执行；前端轮询 job 状态到 done
	writeJSON(w, http.StatusAccepted, map[string]string{"status": "source_deleting"})
}

func (h *Handler) getManifest(w http.ResponseWriter, r *http.Request) {
	id, ok := parseJobID(w, r)
	if !ok {
		return
	}
	job, err := h.repo.Get(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, errBody("job not found"))
		return
	}
	if err != nil {
		slog.Error("get archive job failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
		return
	}
	view, verr := toArchiveJobView(job)
	if verr != nil {
		slog.Error("decode archive job view failed", "err", verr, "id", id)
		writeJSON(w, http.StatusInternalServerError, errBody("internal error"))
		return
	}
	if view.ManifestPath == nil || *view.ManifestPath == "" {
		writeJSON(w, http.StatusNotFound, errBody("manifest not generated yet"))
		return
	}
	m, err := archive.ReadManifest(*view.ManifestPath)
	if err != nil {
		slog.Error("read manifest failed", "err", err, "path", *view.ManifestPath)
		writeJSON(w, http.StatusInternalServerError, errBody("read manifest failed"))
		return
	}
	writeJSON(w, http.StatusOK, m)
}

func parseJobID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	raw := chi.URLParam(r, "job_id")
	id, err := uuid.Parse(raw)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, errBody("invalid job_id"))
		return uuid.Nil, false
	}
	return id, true
}

// parseJobListFilter 解析 archive lane 列表过滤；lane 固定 archive，status 形参降维为 state。
func parseJobListFilter(r *http.Request) domain.SalvageJobListFilter {
	q := r.URL.Query()
	lane := domain.JobLaneArchive
	f := domain.SalvageJobListFilter{Lane: &lane}

	if v := q.Get("salvage_project_id"); v != "" {
		if id, err := uuid.Parse(v); err == nil {
			f.SalvageProjectID = &id
		}
	}
	if v := q.Get("state"); v != "" {
		st := domain.JobBaseState(v)
		f.State = &st
	}
	if v := q.Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			f.Limit = int32(n)
		}
	}
	if v := q.Get("offset"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			f.Offset = int32(n)
		}
	}
	return f
}

func errBody(msg string) map[string]string {
	return map[string]string{"error": msg}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
