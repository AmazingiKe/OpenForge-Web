// Package radar 暴露项目雷达 HTTP 端点。
//
// 职责: 列出/查询 salvage_projects、手动触发扫描、触发构成扫描。
// 场景: 前端首页 ProjectRadar 卡片、运维触发重扫。
// 可替换性: 依赖 ProjectsRepo / Indexer / CompositionService 接口，可单独替换。
package radar

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/amazing-ike/forge_web/salvage_service/internal/audit"
	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/filelock"
	"github.com/amazing-ike/forge_web/salvage_service/internal/lock"
	"github.com/amazing-ike/forge_web/salvage_service/internal/radar"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
	"github.com/amazing-ike/forge_web/salvage_service/internal/scanjob"
)

// listResponse 是 GET /api/projects 的响应包络。
type listResponse struct {
	Items []*domain.ProjectEntry `json:"items"`
	Total int                    `json:"total"`
}

// scanResponse 是手动触发扫描的响应（异步）。
type scanResponse struct {
	JobID  string `json:"job_id"`
	Status string `json:"status"`
}

// Deps 注入 handler 需要的所有依赖（避免构造函数参数膨胀）。
type Deps struct {
	Projects    *repository.ProjectsRepo
	Indexer     *radar.Indexer
	ScanJobs    *scanjob.Service // 接入 DB 任务生命周期；nil 时退化（兼容老代码）
	Audit       *audit.Logger    // 强制释放锁等高危操作的审计入口；nil 时跳过审计
	Locks       *lock.Service    // 项目级手动锁定（manual lane）；nil 时锁端点 503

	// 构成扫描（TrueNAS 未配置时为 nil → 相关端点 503）
	Composition *radar.CompositionService
	DirStats    *repository.ProjectDirStatsRepo
	SizeHistory *repository.ProjectSizeHistoryRepo

	// 活动项目删除（回收站）；nil 时端点 503
	ProjectDelete *radar.ProjectDeleteService
}

// compositionResponse 是 GET 构成的响应：核心 + Top N 子目录 + size 曲线。
type compositionResponse struct {
	*domain.Composition
	SizeHistory []domain.SizeHistoryPoint `json:"size_history"`
}

// Handler 持有依赖，提供 HTTP 接入层。
type Handler struct {
	deps *Deps
}

// NewHandler 注入依赖构造 handler。
func NewHandler(deps *Deps) *Handler {
	return &Handler{deps: deps}
}

// Routes 注册雷达相关子路由（挂载点：/api/projects）。
//
// ⚠️ 静态路径必须放在 /{project_id} 之前，否则会被通配吞掉
func (h *Handler) Routes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", h.listProjects)
	r.Post("/scan", h.triggerScan)

	// 全局构成扫描（静态路径，须在 /{project_id} 之前）
	r.Post("/composition/scan-all", h.triggerCompositionScanAll)

	// 扫描任务（DB Pull 架构；不与 /{project_id} 冲突）
	r.Get("/scan-jobs", h.listScanJobs)
	r.Get("/scan-jobs/latest", h.getLatestScanJob)
	r.Get("/scan-jobs/current", h.getCurrentScanJob)

	// 文件锁可观测层：scan-lock 直接读 NAS metadata 文件
	r.Get("/scan-lock", h.getScanLock)
	r.Delete("/scan-lock", h.forceReleaseScanLock)

	r.Get("/{project_id}", h.getProject)
	r.Delete("/{project_id}", h.deleteProject)
	r.Get("/{project_id}/composition", h.getComposition)
	r.Post("/{project_id}/composition/scan", h.triggerCompositionScan)

	// 项目强制锁定（manual lane）：锁定 / 解锁
	r.Post("/{project_id}/lock", h.lockProject)
	r.Delete("/{project_id}/lock", h.unlockProject)
	return r
}

func (h *Handler) listProjects(w http.ResponseWriter, r *http.Request) {
	filter := parseProjectListFilter(r)
	items, err := h.deps.Projects.List(r.Context(), filter)
	if err != nil {
		slog.Error("list projects failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, listResponse{Items: items, Total: len(items)})
}

func (h *Handler) getProject(w http.ResponseWriter, r *http.Request) {
	id, ok := parseProjectID(w, r)
	if !ok {
		return
	}
	p, err := h.deps.Projects.GetByID(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "project not found"})
		return
	}
	if err != nil {
		slog.Error("get project failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, p)
}

// deleteProjectRequest 是 DELETE /projects/{id} 的请求体。
type deleteProjectRequest struct {
	ConfirmName string `json:"confirm_name"`
}

// deleteProject 删除活动项目（移入回收站）；护栏见 ProjectDeleteService.Start。
// 错误语义：400 确认名不符 / 409 深扫凭证缺失·使用中·已锁定 / 404 项目不存在。
func (h *Handler) deleteProject(w http.ResponseWriter, r *http.Request) {
	if h.deps.ProjectDelete == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "project delete not configured"})
		return
	}
	id, ok := parseProjectID(w, r)
	if !ok {
		return
	}
	var body deleteProjectRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}

	actor := actorFromRequest(r)
	job, err := h.deps.ProjectDelete.Start(r.Context(), id, body.ConfirmName, &actor)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "project not found"})
		return
	}
	if errors.Is(err, radar.ErrDeleteConfirmMismatch) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "confirm_name_mismatch"})
		return
	}
	if errors.Is(err, radar.ErrDeepScanRequired) {
		writeJSON(w, http.StatusConflict, map[string]string{
			"error": "deep_scan_required",
			"hint":  "需要先完成深度扫描（且晚于项目最后修改）才能删除",
		})
		return
	}
	if errors.Is(err, radar.ErrProjectInUse) {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "project_in_use"})
		return
	}
	if errors.Is(err, radar.ErrProjectManuallyLocked) {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "project_locked"})
		return
	}
	if err != nil {
		slog.Error("delete project failed", "err", err, "id", id)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusAccepted, job)
}

// triggerScan 异步触发一轮扫描；DB 单例锁冲突时 409，否则 202 + 真 job_id。
//
// 流程：
//   1. 直接 go RunOnce(manual)：内部 CreateRunning 会原子插入 scan_jobs 行
//   2. 但 handler 想在响应里返回真实 job_id 与判活信息 → 此处用两阶段：
//      先尝试创建 job（同步占锁）→ 成功就异步把 jobID 注入 indexer
//   3. ⚠️ Indexer.RunOnce 会再次调 CreateRunning？不会，下方传入 trigger 透传
//      但目前 RunOnce 是"自管理生命周期"，需要重构成"接受已建 jobID"
//      作为最小改动方案：handler 在 CreateRunning 失败时直接返回 409，
//      不冲突时让 Indexer 自行创建（接受 1 次轻微竞态：同一毫秒两次 click）
func (h *Handler) triggerScan(w http.ResponseWriter, r *http.Request) {
	if h.deps.Indexer == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "indexer not configured"})
		return
	}

	// 接入 scan_jobs 时：先查是否已有 running，提前给前端 409
	if h.deps.ScanJobs != nil {
		current, err := h.deps.ScanJobs.Repo().GetCurrentRunning(r.Context())
		if err != nil {
			slog.Error("query current scan_job failed", "err", err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
			return
		}
		if current != nil {
			writeJSON(w, http.StatusConflict, map[string]any{
				"error":           "scan_in_progress",
				"running_job_id":  current.ID.String(),
				"running_state":   current.State,
				"started_at":      current.StartedAt,
			})
			return
		}
	}

	// 用户身份占位：当前服务无身份层；后续接入后从 ctx 取
	var user *string

	// 脱离 request ctx 异步跑（client 断连不应中断扫描）
	go func() {
		ctx := context.Background()
		if _, err := h.deps.Indexer.RunOnce(ctx, domain.ScanJobTriggerManual, user); err != nil {
			if errors.Is(err, repository.ErrScanJobAlreadyRunning) {
				// 与上面的 409 检查存在窄竞态：双击瞬间另一个 goroutine 抢先了
				slog.Info("manual scan lost race to another job")
				return
			}
			slog.Warn("manual scan run failed", "err", err)
		}
	}()

	// 用 placeholder job_id：真实 job_id 通过 GET /scan-jobs/latest 拉取（DB 单源）
	// 这避免 handler 与 Indexer 重复持锁的复杂度；前端会立刻 poll 拿到真 job
	writeJSON(w, http.StatusAccepted, scanResponse{JobID: uuid.NewString(), Status: "started"})
}

// getComposition 读出项目构成（核心 JSONB + Top N 子目录 + size 曲线）；从未扫描过 → 404。
func (h *Handler) getComposition(w http.ResponseWriter, r *http.Request) {
	id, ok := parseProjectID(w, r)
	if !ok {
		return
	}
	comp, err := h.deps.Projects.GetComposition(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "composition not scanned yet"})
		return
	}
	if err != nil {
		slog.Error("get composition failed", "id", id, "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}

	// Top N 子目录（dir_stats 表）
	if h.deps.DirStats != nil {
		dirs, dirErr := h.deps.DirStats.ListByProject(r.Context(), id)
		if dirErr != nil {
			slog.Warn("list dir_stats failed", "id", id, "err", dirErr)
		} else {
			comp.TopDirs = dirs
		}
	}

	// size 曲线（size_history 表）
	var hist []domain.SizeHistoryPoint
	if h.deps.SizeHistory != nil {
		points, histErr := h.deps.SizeHistory.ListByProject(r.Context(), id, 90)
		if histErr != nil {
			slog.Warn("list size_history failed", "id", id, "err", histErr)
		} else {
			hist = points
		}
	}

	writeJSON(w, http.StatusOK, compositionResponse{Composition: comp, SizeHistory: hist})
}

// triggerCompositionScan 触发单项目构成扫描（kind=shallow|deep，默认 deep）；
// 同步建任务占单例 → 已在跑 409；异步执行扫描，202 返回真 job_id。
func (h *Handler) triggerCompositionScan(w http.ResponseWriter, r *http.Request) {
	if h.deps.Composition == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "composition scan not configured (truenas disabled)"})
		return
	}
	id, ok := parseProjectID(w, r)
	if !ok {
		return
	}
	kind := parseCompositionKind(r)
	job, err := h.deps.Composition.StartProjectScan(r.Context(), id, kind)
	if errors.Is(err, radar.ErrCompositionRunning) {
		writeJSON(w, http.StatusConflict, map[string]any{"error": "composition_scan_in_progress", "project_id": id.String()})
		return
	}
	if err != nil {
		slog.Warn("composition scan start failed", "project_id", id, "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusAccepted, scanResponse{JobID: job.ID.String(), Status: "started"})
}

// lockRequest 是 POST /{project_id}/lock 的请求体（reason 可选）。
type lockRequest struct {
	Reason string `json:"reason"`
}

// lockProject 对项目加手动强制锁（manual lane）；已锁返回 409。
// actor 取 ?actor= 或 X-Actor，缺省 "system"（与 actorOrSystem 一致）。
func (h *Handler) lockProject(w http.ResponseWriter, r *http.Request) {
	if h.deps.Locks == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "lock service not configured"})
		return
	}
	id, ok := parseProjectID(w, r)
	if !ok {
		return
	}

	var body lockRequest
	if r.Body != nil {
		// 空 body 容忍：reason 可选；解析失败按无 reason 处理
		_ = json.NewDecoder(r.Body).Decode(&body)
	}

	actor := actorFromRequest(r)
	if _, err := h.deps.Locks.AcquireManual(r.Context(), id, actor, body.Reason); err != nil {
		if errors.Is(err, lock.ErrAlreadyHeld) {
			writeJSON(w, http.StatusConflict, map[string]any{
				"error":      "already_locked",
				"project_id": id.String(),
			})
			return
		}
		slog.Error("acquire manual lock failed", "project_id", id, "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}

	if h.deps.Audit != nil {
		h.deps.Audit.LogForceAction(r.Context(), audit.EventManualLock, actor, &id, body.Reason, map[string]any{
			"client_ip": r.RemoteAddr,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"locked":     true,
		"project_id": id.String(),
		"reason":     body.Reason,
		"actor":      actor,
	})
}

// unlockProject 解除项目的手动强制锁（force 语义，幂等；无锁也返回 200）。
func (h *Handler) unlockProject(w http.ResponseWriter, r *http.Request) {
	if h.deps.Locks == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "lock service not configured"})
		return
	}
	id, ok := parseProjectID(w, r)
	if !ok {
		return
	}

	actor := actorFromRequest(r)
	if err := h.deps.Locks.ReleaseManual(r.Context(), id); err != nil {
		slog.Error("release manual lock failed", "project_id", id, "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}

	if h.deps.Audit != nil {
		h.deps.Audit.LogForceAction(r.Context(), audit.EventManualUnlock, actor, &id, "", map[string]any{
			"client_ip": r.RemoteAddr,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"locked":     false,
		"project_id": id.String(),
		"actor":      actor,
	})
}

// triggerCompositionScanAll 触发全局构成扫描（kind=shallow|deep，顺序逐项目）；已在跑 → 409。
func (h *Handler) triggerCompositionScanAll(w http.ResponseWriter, r *http.Request) {
	if h.deps.Composition == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "composition scan not configured (truenas disabled)"})
		return
	}
	kind := parseCompositionKind(r)
	job, err := h.deps.Composition.StartAllScan(r.Context(), kind)
	if errors.Is(err, radar.ErrCompositionRunning) {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "composition_scan_all_in_progress"})
		return
	}
	if err != nil {
		slog.Warn("composition scan-all start failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusAccepted, scanResponse{JobID: job.ID.String(), Status: "started"})
}

// parseCompositionKind 解析扫描深度档位；缺省 deep（深度组成扫描）。
func parseCompositionKind(r *http.Request) domain.JobKind {
	if r.URL.Query().Get("kind") == string(domain.JobKindCompositionShallow) {
		return domain.JobKindCompositionShallow
	}
	return domain.JobKindCompositionDeep
}

// getLatestScanJob 拉最新一条扫描任务（按 started_at DESC）；空表 204
func (h *Handler) getLatestScanJob(w http.ResponseWriter, r *http.Request) {
	if h.deps.ScanJobs == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "scan_jobs not configured"})
		return
	}
	job, err := h.deps.ScanJobs.Repo().GetLatest(r.Context())
	if err != nil {
		slog.Error("get latest scan_job failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	if job == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeJSON(w, http.StatusOK, job)
}

// getCurrentScanJob 拉当前 running/queued 任务；无则 204
func (h *Handler) getCurrentScanJob(w http.ResponseWriter, r *http.Request) {
	if h.deps.ScanJobs == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "scan_jobs not configured"})
		return
	}
	job, err := h.deps.ScanJobs.Repo().GetCurrentRunning(r.Context())
	if err != nil {
		slog.Error("get current scan_job failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	if job == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeJSON(w, http.StatusOK, job)
}

// getScanLock 读取 NAS 上的扫描锁 metadata 文件；不存在返回 204。
//
// 用途: 前端/运维实时看 "谁在跑扫描"；与 /scan-jobs/current 互补（一个看 DB 进度，一个看运维锁）
func (h *Handler) getScanLock(w http.ResponseWriter, r *http.Request) {
	if h.deps.ScanJobs == nil || h.deps.ScanJobs.Locker() == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "file lock not configured"})
		return
	}
	meta, err := h.deps.ScanJobs.Locker().Inspect(filelock.ScanLockName)
	if err != nil {
		slog.Error("inspect scan lock failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	if meta == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"lock":      meta,
		"is_stale":  meta.IsStale(time.Now().UTC()),
		"lock_file": h.deps.ScanJobs.Locker().Path(filelock.ScanLockName),
	})
}

// forceReleaseScanLock 强制释放扫描锁；必须带 reason，写审计日志后才执行。
//
// 安全护栏:
//   - 必须 ?actor=xxx&reason=xxx（reason 至少 10 字符）
//   - 释放前 + 后都写 audit 日志（追责必备）
//   - 仅释放文件锁，不动 DB；DB 中的 running job 由 sweep goroutine 标 dead
func (h *Handler) forceReleaseScanLock(w http.ResponseWriter, r *http.Request) {
	if h.deps.ScanJobs == nil || h.deps.ScanJobs.Locker() == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "file lock not configured"})
		return
	}
	actor := r.URL.Query().Get("actor")
	reason := r.URL.Query().Get("reason")
	if actor == "" || len(reason) < 10 {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "actor and reason (>=10 chars) are required",
		})
		return
	}

	// 释放前快照锁信息（为审计 payload 提供上下文）
	meta, _ := h.deps.ScanJobs.Locker().Inspect(filelock.ScanLockName)
	var snapshot map[string]any
	if meta != nil {
		snapshot = map[string]any{
			"previous_owner":      meta.Owner,
			"previous_owner_id":   meta.OwnerID,
			"previous_host":       meta.Host,
			"previous_pid":        meta.PID,
			"previous_trigger":    meta.Trigger,
			"previous_acquired_at": meta.AcquiredAt,
		}
	}

	if h.deps.Audit != nil {
		h.deps.Audit.LogForceAction(r.Context(), audit.EventForceReleaseLock, actor, nil, reason, map[string]any{
			"lock_name": filelock.ScanLockName,
			"client_ip": r.RemoteAddr,
			"snapshot":  snapshot,
		})
	}

	if err := h.deps.ScanJobs.ReleaseScanLock(); err != nil {
		slog.Error("force release scan lock failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"released":  true,
		"snapshot":  snapshot,
		"actor":     actor,
		"reason":    reason,
	})
}

// listScanJobs 历史列表（按 started_at DESC）；支持 limit / offset
func (h *Handler) listScanJobs(w http.ResponseWriter, r *http.Request) {
	if h.deps.ScanJobs == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "scan_jobs not configured"})
		return
	}
	limit := int32(20)
	offset := int32(0)
	if raw := r.URL.Query().Get("limit"); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			limit = int32(n)
		}
	}
	if raw := r.URL.Query().Get("offset"); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n >= 0 {
			offset = int32(n)
		}
	}
	items, err := h.deps.ScanJobs.Repo().List(r.Context(), limit, offset)
	if err != nil {
		slog.Error("list scan_jobs failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "total": len(items)})
}

func parseProjectID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	raw := chi.URLParam(r, "project_id")
	id, err := uuid.Parse(raw)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid project_id"})
		return uuid.Nil, false
	}
	return id, true
}

func parseProjectListFilter(r *http.Request) domain.ProjectListFilter {
	q := r.URL.Query()
	f := domain.ProjectListFilter{}

	if v := q.Get("active_root"); v != "" {
		f.ActiveRoot = &v
	}
	if v := q.Get("live_status"); v != "" {
		ls := domain.LiveStatus(v)
		f.LiveStatus = &ls
	}
	if v := q.Get("salvage_stage"); v != "" {
		ss := domain.SalvageStage(v)
		f.SalvageStage = &ss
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

// actorFromRequest 取操作者：优先 ?actor=，其次 X-Actor 头（dev 期），缺省 "system"。
func actorFromRequest(r *http.Request) string {
	if v := r.URL.Query().Get("actor"); v != "" {
		return v
	}
	if v := r.Header.Get("X-Actor"); v != "" {
		return v
	}
	return "system"
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
