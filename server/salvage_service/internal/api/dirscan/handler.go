// Package dirscan 暴露清扫目录扫描 HTTP 端点（清扫重做·阶段一）。
//
// 职责: 对任意文件夹路径发起浅/深目录扫描、查会话/目录树、取消；解耦归档项目。
// 场景: 前端清扫工作台「选文件夹 → 浅/深扫描 → 看目录树」。
// 挂载点: /api/scavenge/dir-scans
package dirscan

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/dirscan"
	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// Deps 注入 handler 依赖。
type Deps struct {
	Service *dirscan.Service
	Jobs    *repository.JobsRepo
	Dirs    *repository.ScavengeDirsRepo
}

// Handler 持有依赖。
type Handler struct {
	deps *Deps
}

// NewHandler 构造 handler。
func NewHandler(deps *Deps) *Handler {
	return &Handler{deps: deps}
}

// Routes 注册目录扫描子路由（挂载点：/api/scavenge/dir-scans）。
func (h *Handler) Routes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", h.list)
	r.Post("/", h.create)
	r.Post("/delete", h.delete)
	r.Get("/{scan_id}", h.get)
	r.Get("/{scan_id}/dirs", h.listDirs)
	r.Post("/{scan_id}/cancel", h.cancel)
	r.Post("/{scan_id}/migrate", h.migrate)
	r.Post("/{scan_id}/align", h.align)
	return r
}

// createRequest 是 POST /dir-scans 请求体。
type createRequest struct {
	RootPath  string  `json:"root_path"`
	Depth     string  `json:"depth"` // shallow | deep
	CreatedBy *string `json:"created_by,omitempty"`
}

type listResponse struct {
	Items []*domain.SalvageJob `json:"items"`
	Total int                  `json:"total"`
}

type dirsResponse struct {
	Items []domain.DirNode `json:"items"`
	Total int              `json:"total"`
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var body createRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	if body.RootPath == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "root_path is required"})
		return
	}
	depth := domain.DirScanDepth(body.Depth)
	if !depth.Valid() {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "depth must be shallow or deep"})
		return
	}
	// 校验路径存在且是目录
	info, err := os.Stat(body.RootPath)
	if err != nil || !info.IsDir() {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "root_path is not an accessible directory"})
		return
	}
	job, err := h.deps.Service.StartScan(r.Context(), body.RootPath, depth, body.CreatedBy)
	if err != nil {
		slog.Error("start dir-scan failed", "err", err, "root", body.RootPath)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusCreated, job)
}

// deleteRequest 是 POST /dir-scans/delete 请求体。
// mode=trash|permanent 时 targets 必填（显式选取）；mode=rule 时 rule_spec 必填；mode=smart 时无需 targets。
type deleteRequest struct {
	ScanID    string           `json:"scan_id"`
	Mode      string           `json:"mode"` // trash | permanent | rule | smart
	Targets   []string         `json:"targets,omitempty"`
	RuleSpec  *domain.RuleSpec `json:"rule_spec,omitempty"`
	CreatedBy *string          `json:"created_by,omitempty"`
}

// delete 在某次扫描结果上对目录执行删除：显式选取(trash/permanent) 或 自动选取(rule/smart)。
// 返回删除任务，前端轮询其进度。
func (h *Handler) delete(w http.ResponseWriter, r *http.Request) {
	var body deleteRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	scanID, err := uuid.Parse(body.ScanID)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid scan_id"})
		return
	}
	mode := domain.DeleteMode(body.Mode)
	if !mode.Valid() {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "mode must be trash | permanent | rule | smart"})
		return
	}

	job, err := h.dispatchDelete(r, scanID, mode, body)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, job)
}

// dispatchDelete 按 mode 分派到对应删除入口；入参校验失败回 error（→ 400）。
func (h *Handler) dispatchDelete(r *http.Request, scanID uuid.UUID, mode domain.DeleteMode, body deleteRequest) (*domain.SalvageJob, error) {
	if mode == domain.DeleteModeRule {
		if body.RuleSpec == nil {
			return nil, errBadInput("rule_spec is required for mode=rule")
		}
		return h.deps.Service.StartRuleDelete(r.Context(), scanID, *body.RuleSpec, body.CreatedBy)
	}
	if mode == domain.DeleteModeSmart {
		return h.deps.Service.StartSmartDelete(r.Context(), scanID, body.CreatedBy)
	}
	if len(body.Targets) == 0 {
		return nil, errBadInput("targets is required")
	}
	return h.deps.Service.StartDelete(r.Context(), scanID, mode, body.Targets, body.CreatedBy)
}

// migrateRequest 是 POST /dir-scans/{id}/migrate 请求体。
type migrateRequest struct {
	TargetRoot string   `json:"target_root"`
	Sources    []string `json:"sources"`
	CreatedBy  *string  `json:"created_by,omitempty"`
}

// migrate 把某次扫描结果集内选中的目录迁移到目标根（同卷 rename / 跨卷 copy）；返回迁移任务。
func (h *Handler) migrate(w http.ResponseWriter, r *http.Request) {
	id, ok := parseScanID(w, r)
	if !ok {
		return
	}
	var body migrateRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	if body.TargetRoot == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "target_root is required"})
		return
	}
	if len(body.Sources) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "sources is required"})
		return
	}
	job, err := h.deps.Service.StartMigrate(r.Context(), id, body.TargetRoot, body.Sources, body.CreatedBy)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, job)
}

// alignRequest 是 POST /dir-scans/{id}/align 请求体。
type alignRequest struct {
	ActiveProjectPath string  `json:"active_project_path,omitempty"`
	CreatedBy         *string `json:"created_by,omitempty"`
}

// align 按活动项目构成快照补齐归档现状缺失的子目录；未收录活动项目回 409。
func (h *Handler) align(w http.ResponseWriter, r *http.Request) {
	id, ok := parseScanID(w, r)
	if !ok {
		return
	}
	var body alignRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	job, err := h.deps.Service.StartAlign(r.Context(), id, body.ActiveProjectPath, body.CreatedBy)
	if errors.Is(err, dirscan.ErrAlignProjectNotEnrolled) {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "active project not enrolled, scan first"})
		return
	}
	if errors.Is(err, dirscan.ErrAlignNoComposition) {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "active project has no composition snapshot, scan first"})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, job)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	jobs, err := h.deps.Service.ListScans(r.Context(), 0)
	if err != nil {
		slog.Error("list dir-scans failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, listResponse{Items: jobs, Total: len(jobs)})
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	id, ok := parseScanID(w, r)
	if !ok {
		return
	}
	job, err := h.deps.Jobs.Get(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "scan not found"})
		return
	}
	if err != nil {
		slog.Error("get dir-scan failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, job)
}

func (h *Handler) listDirs(w http.ResponseWriter, r *http.Request) {
	id, ok := parseScanID(w, r)
	if !ok {
		return
	}
	dirs, err := h.deps.Dirs.ListByScan(r.Context(), id)
	if err != nil {
		slog.Error("list dir-scan dirs failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, dirsResponse{Items: dirs, Total: len(dirs)})
}

func (h *Handler) cancel(w http.ResponseWriter, r *http.Request) {
	id, ok := parseScanID(w, r)
	if !ok {
		return
	}
	if err := h.deps.Service.Cancel(r.Context(), id); err != nil {
		slog.Error("cancel dir-scan failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"cancelled": true, "scan_id": id.String()})
}

func parseScanID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "scan_id"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid scan_id"})
		return uuid.Nil, false
	}
	return id, true
}

// errBadInput 包装一条入参校验错误（→ 400），消息直接回前端。
func errBadInput(msg string) error {
	return errors.New(msg)
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
