// Package jobs 暴露统一任务（salvage_jobs）HTTP 端点。
//
// 职责: 跨 lane 的任务列表 / 详情 / latest / current / 取消 / 软删（先 cancel 后 delete）。
// 场景: 前端统一任务面板；浅深构成扫描的进度查询与生命周期管理。
// 可替换性: 依赖 JobsRepo（数据）+ CompositionService（composition lane 的内存取消）。
package jobs

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/radar"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// RunStopper 是「停止进程内执行」的最小抽象：只取消执行上下文，不写任何状态。
// pause 分派用；composition / scavenge / archive 三个服务各自实现。
type RunStopper interface {
	StopRun(jobID uuid.UUID) bool
}

// Deps 注入统一任务 handler 的依赖。
type Deps struct {
	Jobs        *repository.JobsRepo
	Composition *radar.CompositionService // composition lane 取消分派；可为 nil（truenas 未配置）
	Scavenge    RunStopper                // scavenge lane 暂停分派（dirscan.Service）；可为 nil
	Archive     RunStopper                // archive lane 暂停分派（archive.Orchestrator）；可为 nil（env 未配置）
}

// Handler 持有依赖，提供 HTTP 接入层。
type Handler struct {
	deps *Deps
}

// NewHandler 注入依赖构造 handler。
func NewHandler(deps *Deps) *Handler {
	return &Handler{deps: deps}
}

// Routes 注册统一任务子路由（挂载点：/api/v1/jobs）。
// ⚠️ 静态路径（latest/current）须在 /{job_id} 之前，否则被通配吞掉。
func (h *Handler) Routes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", h.list)
	r.Get("/latest", h.latest)
	r.Get("/current", h.current)
	r.Get("/{job_id}", h.get)
	r.Post("/{job_id}/cancel", h.cancel)
	r.Post("/{job_id}/pause", h.pause)
	r.Post("/{job_id}/resume", h.resume)
	r.Delete("/history", h.clearHistory) // 静态路径须在 /{job_id} 之前
	r.Delete("/{job_id}", h.delete)
	return r
}

// clearHistory 一键软删全部终态任务（历史流水清空）；inflight 不受影响。
func (h *Handler) clearHistory(w http.ResponseWriter, r *http.Request) {
	n, err := h.deps.Jobs.SoftDeleteTerminal(r.Context())
	if err != nil {
		slog.Error("clear salvage_jobs history failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": n})
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	filter := parseJobListFilter(r)
	items, err := h.deps.Jobs.List(r.Context(), filter)
	if err != nil {
		slog.Error("list salvage_jobs failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "total": len(items)})
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	id, ok := parseJobID(w, r)
	if !ok {
		return
	}
	job, err := h.deps.Jobs.Get(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "job not found"})
		return
	}
	if err != nil {
		slog.Error("get salvage_job failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, job)
}

// latest 取指定 lane (+project) 最新一条任务；空则 204。lane 必填。
func (h *Handler) latest(w http.ResponseWriter, r *http.Request) {
	lane, ok := parseLaneRequired(w, r)
	if !ok {
		return
	}
	job, err := h.deps.Jobs.GetLatest(r.Context(), lane, parseProjectIDQuery(r))
	if err != nil {
		slog.Error("get latest salvage_job failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	if job == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeJSON(w, http.StatusOK, job)
}

// current 取指定 lane (+project) 当前 inflight 任务；无则 204。lane 必填。
func (h *Handler) current(w http.ResponseWriter, r *http.Request) {
	lane, ok := parseLaneRequired(w, r)
	if !ok {
		return
	}
	job, err := h.deps.Jobs.GetCurrentInflight(r.Context(), lane, parseProjectIDQuery(r))
	if err != nil {
		slog.Error("get current salvage_job failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	if job == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeJSON(w, http.StatusOK, job)
}

// cancel 取消 inflight 任务；已终态返回 409。按 lane 分派内存取消（composition）或 DB 标记。
func (h *Handler) cancel(w http.ResponseWriter, r *http.Request) {
	id, ok := parseJobID(w, r)
	if !ok {
		return
	}
	job, err := h.deps.Jobs.Get(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "job not found"})
		return
	}
	if err != nil {
		slog.Error("get salvage_job for cancel failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	if job.State.IsTerminal() {
		writeJSON(w, http.StatusConflict, map[string]any{"error": "job_already_terminal", "state": job.State})
		return
	}

	switch job.Lane {
	case domain.JobLaneComposition:
		if h.deps.Composition != nil {
			if cancelErr := h.deps.Composition.Cancel(r.Context(), id); cancelErr != nil {
				slog.Warn("composition cancel failed", "job_id", id, "err", cancelErr)
			}
		} else {
			_, _ = h.deps.Jobs.UpdateStateIf(r.Context(), id, inflightStates(), domain.BaseStateCancelled, nil, nil)
		}
	default:
		// 其余 lane 暂仅 DB 标记（worker 取消随对应 lane 迁入 jobs 后接入）
		_, _ = h.deps.Jobs.UpdateStateIf(r.Context(), id, inflightStates(), domain.BaseStateCancelled, nil, nil)
	}
	// 溯源：记录取消操作人（actor 缺省为 nil，列留空而非伪造 system）
	if recErr := h.deps.Jobs.RecordActor(r.Context(), id, domain.JobActionCancel, parseActor(r)); recErr != nil {
		slog.Warn("record cancel actor failed", "job_id", id, "err", recErr)
	}
	writeJSON(w, http.StatusOK, map[string]any{"cancelled": true, "job_id": id.String()})
}

// pause 暂停 inflight 任务：queued|running → paused，记录操作人，并按 lane 取消进程内执行。
// 语义：整任务作废（不保留断点，恢复=从头重跑）；先落 paused 状态，再 StopRun 让 worker 真正停下
// （worker 侧条件流转保证 paused 行不被复活/覆盖）。终态 / 已暂停返回 409。
func (h *Handler) pause(w http.ResponseWriter, r *http.Request) {
	id, ok := parseJobID(w, r)
	if !ok {
		return
	}
	job, err := h.deps.Jobs.Get(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "job not found"})
		return
	}
	if err != nil {
		slog.Error("get salvage_job for pause failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	moved, err := h.deps.Jobs.UpdateStateIf(
		r.Context(), id,
		[]domain.JobBaseState{domain.BaseStateQueued, domain.BaseStateRunning},
		domain.BaseStatePaused, nil, nil,
	)
	if err != nil {
		slog.Error("pause salvage_job failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	if !moved {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "job_not_pausable", "hint": "only queued/running jobs can be paused"})
		return
	}
	h.stopRunForPause(job)
	if recErr := h.deps.Jobs.RecordActor(r.Context(), id, domain.JobActionPause, parseActor(r)); recErr != nil {
		slog.Warn("record pause actor failed", "job_id", id, "err", recErr)
	}
	writeJSON(w, http.StatusOK, map[string]any{"paused": true, "job_id": id.String()})
}

// stopRunForPause 按 lane 取消进程内执行上下文（best-effort）。
// scan lane 无执行取消句柄（短任务，手动触发），暂停仅 DB 标记。
func (h *Handler) stopRunForPause(job *domain.SalvageJob) {
	var stopped bool
	switch job.Lane {
	case domain.JobLaneComposition:
		if h.deps.Composition != nil {
			stopped = h.deps.Composition.StopRun(job.ID)
		}
	case domain.JobLaneScavenge:
		if h.deps.Scavenge != nil {
			stopped = h.deps.Scavenge.StopRun(job.ID)
		}
	case domain.JobLaneArchive:
		if h.deps.Archive != nil {
			stopped = h.deps.Archive.StopRun(job.ID)
		}
	default:
		return
	}
	if !stopped {
		slog.Info("pause: no in-process run handle (already finished or other process)",
			"job_id", job.ID, "lane", job.Lane)
	}
}

// resume 恢复已暂停任务：终结旧行(paused→cancelled) + 记录恢复人，
// 返回重触发提示（lane/kind/project/payload），由前端走原 lane 端点从头重跑（不续断点）。
// 不在此创建新行：执行始终由各 lane 专属触发端点驱动，裸 queued 行无 worker 接管，
// 且 scan/composition 的 inflight 唯一索引会拦截"旧行未终结即插新行"。
func (h *Handler) resume(w http.ResponseWriter, r *http.Request) {
	id, ok := parseJobID(w, r)
	if !ok {
		return
	}
	job, err := h.deps.Jobs.Get(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "job not found"})
		return
	}
	if err != nil {
		slog.Error("get salvage_job for resume failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	if job.State != domain.BaseStatePaused {
		writeJSON(w, http.StatusConflict, map[string]any{"error": "job_not_paused", "state": job.State})
		return
	}
	reason := "resumed: superseded by a fresh run"
	moved, err := h.deps.Jobs.UpdateStateIf(
		r.Context(), id,
		[]domain.JobBaseState{domain.BaseStatePaused},
		domain.BaseStateCancelled, nil, &reason,
	)
	if err != nil {
		slog.Error("terminalize paused salvage_job failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	if !moved {
		// 并发竞态：期间状态已变（如被取消）
		writeJSON(w, http.StatusConflict, map[string]string{"error": "job_not_paused"})
		return
	}
	if recErr := h.deps.Jobs.RecordActor(r.Context(), id, domain.JobActionResume, parseActor(r)); recErr != nil {
		slog.Warn("record resume actor failed", "job_id", id, "err", recErr)
	}
	// 返回重触发提示：前端据此调用对应 lane 的触发端点从头重跑
	writeJSON(w, http.StatusOK, map[string]any{
		"resumed":            true,
		"parent_job_id":      id.String(),
		"lane":               job.Lane,
		"kind":               job.Kind,
		"salvage_project_id": job.SalvageProjectID,
		"payload":            job.Payload,
	})
}

// delete 软删任务；非终态返回 409（必须先 cancel）。
func (h *Handler) delete(w http.ResponseWriter, r *http.Request) {
	id, ok := parseJobID(w, r)
	if !ok {
		return
	}
	err := h.deps.Jobs.SoftDelete(r.Context(), id)
	if errors.Is(err, repository.ErrJobNotTerminal) {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "job_not_terminal", "hint": "cancel the job first"})
		return
	}
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "job not found"})
		return
	}
	if err != nil {
		slog.Error("soft delete salvage_job failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// inflightStates 复用 domain 的 inflight 集合语义（queued/running/paused）。
func inflightStates() []domain.JobBaseState {
	return []domain.JobBaseState{domain.BaseStateQueued, domain.BaseStateRunning, domain.BaseStatePaused}
}

func parseJobID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "job_id"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid job_id"})
		return uuid.Nil, false
	}
	return id, true
}

func parseLaneRequired(w http.ResponseWriter, r *http.Request) (domain.JobLane, bool) {
	v := r.URL.Query().Get("lane")
	if v == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "lane query param required"})
		return "", false
	}
	return domain.JobLane(v), true
}

// parseActor 取操作人：优先 ?actor= 查询参（对齐 config/radar 写操作约定），
// 退而取 X-Actor 头；都缺则返回 nil（溯源列留空，不伪造 system）。
func parseActor(r *http.Request) *string {
	v := r.URL.Query().Get("actor")
	if v == "" {
		v = r.Header.Get("X-Actor")
	}
	if v == "" {
		return nil
	}
	return &v
}

func parseProjectIDQuery(r *http.Request) *uuid.UUID {
	v := r.URL.Query().Get("project_id")
	if v == "" {
		return nil
	}
	id, err := uuid.Parse(v)
	if err != nil {
		return nil
	}
	return &id
}

func parseJobListFilter(r *http.Request) domain.SalvageJobListFilter {
	q := r.URL.Query()
	f := domain.SalvageJobListFilter{}
	if v := q.Get("lane"); v != "" {
		l := domain.JobLane(v)
		f.Lane = &l
	}
	if v := q.Get("kind"); v != "" {
		k := domain.JobKind(v)
		f.Kind = &k
	}
	if v := q.Get("state"); v != "" {
		st := domain.JobBaseState(v)
		f.State = &st
	}
	if id := parseProjectIDQuery(r); id != nil {
		f.SalvageProjectID = id
	}
	if q.Get("include_deleted") == "true" {
		f.IncludeDeleted = true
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

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
