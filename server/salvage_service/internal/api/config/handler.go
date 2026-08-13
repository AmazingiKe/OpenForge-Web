// Package config 暴露 Salvage 配置类 HTTP 端点（active_roots / archive_targets / settings）。
//
// 职责: 提供 active_roots / archive_targets 的 CRUD + primary active root 读写。
// 场景: 前端 SettingsPage（salvage-config tab）+ Salvage 操作页选目标。
// 可替换性: handler 仅依赖 Repo；rules 完全集中在 SQL 层。
package config

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"golang.org/x/sync/errgroup"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
	"github.com/amazing-ike/forge_web/salvage_service/internal/probe"
	"github.com/amazing-ike/forge_web/salvage_service/internal/repository"
)

// Handler 持有配置类 repo（active roots / archive targets / settings KV / 黑名单）。
type Handler struct {
	roots    *repository.ActiveRootsRepo
	targets  *repository.ArchiveTargetsRepo
	settings *repository.SettingsRepo
	excluded *repository.ExcludedNamesRepo
}

// NewHandler 注入依赖（excluded 为 nil 时对应路由不应被挂载）。
func NewHandler(roots *repository.ActiveRootsRepo, targets *repository.ArchiveTargetsRepo, settings *repository.SettingsRepo, excluded *repository.ExcludedNamesRepo) *Handler {
	return &Handler{roots: roots, targets: targets, settings: settings, excluded: excluded}
}

// MountActiveRoots 挂载 active-roots 子路由（含 /primary）。
func (h *Handler) MountActiveRoots(r chi.Router) {
	r.Get("/", h.listActiveRoots)
	r.Post("/", h.createActiveRoot)
	r.Get("/primary", h.getPrimaryActiveRoot)
	r.Put("/primary", h.setPrimaryActiveRoot)
	r.Patch("/{id}", h.updateActiveRoot)
	r.Delete("/{id}", h.deleteActiveRoot)
}

// MountArchiveTargets 挂载 archive-targets 子路由。
func (h *Handler) MountArchiveTargets(r chi.Router) {
	r.Get("/", h.listArchiveTargets)
	r.Post("/", h.createArchiveTarget)
	r.Patch("/{id}", h.updateArchiveTarget)
	r.Delete("/{id}", h.deleteArchiveTarget)
}

// MountExcludedNames 挂载非项目名称黑名单子路由（list/create/delete）。
func (h *Handler) MountExcludedNames(r chi.Router) {
	r.Get("/", h.listExcludedNames)
	r.Post("/", h.createExcludedName)
	r.Delete("/{id}", h.deleteExcludedName)
}

// MountSettings 挂载 settings KV 子路由（list/get/patch）。
//
// 设计要点:
//   - 不暴露 DELETE（设置只能改值，不能删 key，避免破坏运行时契约）
//   - PATCH 接受任意 JSON value（schema 校验在前端表单层做）
//   - 写操作需要 ?actor=xxx 用于审计
func (h *Handler) MountSettings(r chi.Router) {
	r.Get("/", h.listSettings)
	r.Get("/{key}", h.getSetting)
	r.Patch("/{key}", h.patchSetting)
}

// ---------- excluded names（非项目名称黑名单）----------

type createExcludedNameReq struct {
	Name   string  `json:"name"`
	Reason *string `json:"reason,omitempty"`
}

type listExcludedNamesResp struct {
	Items []domain.ExcludedName `json:"items"`
	Total int                   `json:"total"`
}

func (h *Handler) listExcludedNames(w http.ResponseWriter, r *http.Request) {
	onlyEnabled := r.URL.Query().Get("only_enabled") == "true"
	items, err := h.excluded.List(r.Context(), onlyEnabled)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, listExcludedNamesResp{Items: items, Total: len(items)})
}

func (h *Handler) createExcludedName(w http.ResponseWriter, r *http.Request) {
	var body createExcludedNameReq
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	if body.Name == "" {
		writeErr(w, http.StatusBadRequest, "name is required")
		return
	}
	out, err := h.excluded.Create(r.Context(), body.Name, body.Reason)
	if errors.Is(err, repository.ErrDuplicateExcludedName) {
		writeErr(w, http.StatusConflict, "name already excluded")
		return
	}
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, out)
}

func (h *Handler) deleteExcludedName(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	if err := h.excluded.Delete(r.Context(), id); errors.Is(err, repository.ErrNotFound) {
		writeErr(w, http.StatusNotFound, "excluded name not found")
		return
	} else if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------- active roots ----------

type createActiveRootReq struct {
	Path            string  `json:"path"`
	Label           *string `json:"label,omitempty"`
	Enabled         *bool   `json:"enabled,omitempty"`
	IncludeChildren *bool   `json:"include_children,omitempty"`
}

type updateActiveRootReq struct {
	Path            *string `json:"path,omitempty"`
	Label           *string `json:"label,omitempty"`
	Enabled         *bool   `json:"enabled,omitempty"`
	IncludeChildren *bool   `json:"include_children,omitempty"`
}

type setPrimaryReq struct {
	ID uuid.UUID `json:"id"`
}

// activeRootDTO 是 list 响应里的单条记录：domain + 实时探测健康指标。
type activeRootDTO struct {
	*domain.ActiveRoot
	probe.DiskInfo
}

// archiveTargetDTO 是 list 响应里的单条记录：domain + 实时探测健康指标。
type archiveTargetDTO struct {
	*domain.ArchiveTarget
	probe.DiskInfo
}

type listActiveRootsResp struct {
	Items     []*activeRootDTO `json:"items"`
	PrimaryID *uuid.UUID       `json:"primary_id,omitempty"`
}

// probePathsConcurrent 对多条路径并发探测；errgroup 限制至 8 并发；fail-soft 即每条独立。
func probePathsConcurrent(ctx context.Context, paths []string) []probe.DiskInfo {
	out := make([]probe.DiskInfo, len(paths))
	if len(paths) == 0 {
		return out
	}
	if len(paths) == 1 {
		info, _ := probe.Probe(ctx, paths[0])
		out[0] = info
		return out
	}
	g, gctx := errgroup.WithContext(ctx)
	g.SetLimit(8)
	for i, p := range paths {
		idx, path := i, p
		g.Go(func() error {
			info, _ := probe.Probe(gctx, path)
			out[idx] = info
			return nil
		})
	}
	_ = g.Wait()
	return out
}

func (h *Handler) listActiveRoots(w http.ResponseWriter, r *http.Request) {
	onlyEnabled := r.URL.Query().Get("only_enabled") == "true"
	items, err := h.roots.List(r.Context(), onlyEnabled)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	paths := make([]string, len(items))
	for i, it := range items {
		paths[i] = it.Path
	}
	probes := probePathsConcurrent(r.Context(), paths)
	dtos := make([]*activeRootDTO, len(items))
	for i, it := range items {
		dtos[i] = &activeRootDTO{ActiveRoot: it, DiskInfo: probes[i]}
	}
	primary, _ := h.readPrimaryID(r)
	writeJSON(w, http.StatusOK, listActiveRootsResp{Items: dtos, PrimaryID: primary})
}

func (h *Handler) createActiveRoot(w http.ResponseWriter, r *http.Request) {
	var body createActiveRootReq
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	if body.Path == "" {
		writeErr(w, http.StatusBadRequest, "path is required")
		return
	}
	enabled := true
	if body.Enabled != nil {
		enabled = *body.Enabled
	}
	includeChildren := false
	if body.IncludeChildren != nil {
		includeChildren = *body.IncludeChildren
	}
	id, err := h.roots.Create(r.Context(), &domain.ActiveRoot{
		Path:            body.Path,
		Label:           body.Label,
		Enabled:         enabled,
		IncludeChildren: includeChildren,
	})
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	out, err := h.roots.Get(r.Context(), id)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, out)
}

func (h *Handler) updateActiveRoot(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	var body updateActiveRootReq
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	if err := h.roots.Update(r.Context(), id, body.Path, body.Label, body.Enabled, body.IncludeChildren); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "not found")
			return
		}
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	out, _ := h.roots.Get(r.Context(), id)
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) deleteActiveRoot(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	if err := h.roots.Delete(r.Context(), id); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "not found")
			return
		}
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	// 同步清掉 primary 设置（若指向被删项）
	primary, _ := h.readPrimaryID(r)
	if primary != nil && *primary == id {
		_ = h.settings.Delete(r.Context(), domain.SettingKeyPrimaryActiveRootID)
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) getPrimaryActiveRoot(w http.ResponseWriter, r *http.Request) {
	id, err := h.readPrimaryID(r)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	if id == nil {
		writeJSON(w, http.StatusOK, map[string]any{"primary_id": nil, "root": nil})
		return
	}
	root, err := h.roots.Get(r.Context(), *id)
	if errors.Is(err, repository.ErrNotFound) {
		// primary 指向已删除 → 清掉脏数据
		_ = h.settings.Delete(r.Context(), domain.SettingKeyPrimaryActiveRootID)
		writeJSON(w, http.StatusOK, map[string]any{"primary_id": nil, "root": nil})
		return
	}
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"primary_id": id, "root": root})
}

func (h *Handler) setPrimaryActiveRoot(w http.ResponseWriter, r *http.Request) {
	var body setPrimaryReq
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	if body.ID == uuid.Nil {
		writeErr(w, http.StatusBadRequest, "id is required")
		return
	}
	if _, err := h.roots.Get(r.Context(), body.ID); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "active root not found")
			return
		}
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	raw, _ := json.Marshal(body.ID.String())
	if err := h.settings.Upsert(r.Context(), domain.SettingKeyPrimaryActiveRootID, raw, ""); err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"primary_id": body.ID})
}

// readPrimaryID 读 settings 表里的 primary_active_root_id；不存在返回 nil。
func (h *Handler) readPrimaryID(r *http.Request) (*uuid.UUID, error) {
	s, err := h.settings.Get(r.Context(), domain.SettingKeyPrimaryActiveRootID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var raw string
	if err := json.Unmarshal(s.Value, &raw); err != nil {
		return nil, err
	}
	id, err := uuid.Parse(raw)
	if err != nil {
		return nil, err
	}
	return &id, nil
}

// ---------- archive targets ----------

type createArchiveTargetReq struct {
	Path            string  `json:"path"`
	Label           *string `json:"label,omitempty"`
	Enabled         *bool   `json:"enabled,omitempty"`
	IncludeChildren *bool   `json:"include_children,omitempty"`
	IsDefault       *bool   `json:"is_default,omitempty"`
}

type updateArchiveTargetReq struct {
	Path            *string `json:"path,omitempty"`
	Label           *string `json:"label,omitempty"`
	Enabled         *bool   `json:"enabled,omitempty"`
	IncludeChildren *bool   `json:"include_children,omitempty"`
	IsDefault       *bool   `json:"is_default,omitempty"`
}

func (h *Handler) listArchiveTargets(w http.ResponseWriter, r *http.Request) {
	onlyEnabled := r.URL.Query().Get("only_enabled") == "true"
	items, err := h.targets.List(r.Context(), onlyEnabled)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	paths := make([]string, len(items))
	for i, it := range items {
		paths[i] = it.Path
	}
	probes := probePathsConcurrent(r.Context(), paths)
	dtos := make([]*archiveTargetDTO, len(items))
	for i, it := range items {
		dtos[i] = &archiveTargetDTO{ArchiveTarget: it, DiskInfo: probes[i]}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": dtos})
}

func (h *Handler) createArchiveTarget(w http.ResponseWriter, r *http.Request) {
	var body createArchiveTargetReq
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	if body.Path == "" {
		writeErr(w, http.StatusBadRequest, "path is required")
		return
	}
	enabled := true
	if body.Enabled != nil {
		enabled = *body.Enabled
	}
	isDefault := false
	if body.IsDefault != nil {
		isDefault = *body.IsDefault
	}
	includeChildren := false
	if body.IncludeChildren != nil {
		includeChildren = *body.IncludeChildren
	}
	id, err := h.targets.Create(r.Context(), &domain.ArchiveTarget{
		Path:            body.Path,
		Label:           body.Label,
		Enabled:         enabled,
		IncludeChildren: includeChildren,
		IsDefault:       isDefault,
	})
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	out, _ := h.targets.Get(r.Context(), id)
	writeJSON(w, http.StatusCreated, out)
}

func (h *Handler) updateArchiveTarget(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	var body updateArchiveTargetReq
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	if err := h.targets.Update(r.Context(), id, body.Path, body.Label, body.Enabled, body.IncludeChildren, body.IsDefault); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "not found")
			return
		}
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	out, _ := h.targets.Get(r.Context(), id)
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) deleteArchiveTarget(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	// archive job 与 target 已是弱关联（盘=真相源），删除统一走软删保留审计；
	// 不再做引用检查（历史的 hard 参数失效，物理硬删如有需要在 v2 单独设计）。
	if err := h.targets.SoftDelete(r.Context(), id); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "not found")
			return
		}
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------- settings KV ----------

// listSettings 一次返回所有配置（按 key 字典序）；前端设置页一次性渲染。
func (h *Handler) listSettings(w http.ResponseWriter, r *http.Request) {
	items, err := h.settings.List(r.Context())
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "total": len(items)})
}

// getSetting 拿单条配置；未命中 404。
func (h *Handler) getSetting(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")
	if key == "" {
		writeErr(w, http.StatusBadRequest, "key required")
		return
	}
	s, err := h.settings.Get(r.Context(), key)
	if errors.Is(err, repository.ErrNotFound) {
		writeErr(w, http.StatusNotFound, "setting not found")
		return
	}
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, s)
}

// patchSetting 更新配置；?actor=xxx 写入 updated_by。
//
// body: {"value": <任意 JSON>}
func (h *Handler) patchSetting(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")
	if key == "" {
		writeErr(w, http.StatusBadRequest, "key required")
		return
	}
	actor := r.URL.Query().Get("actor")
	var body struct {
		Value json.RawMessage `json:"value"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	if len(body.Value) == 0 {
		writeErr(w, http.StatusBadRequest, "value is required")
		return
	}
	// 校验 value 是合法 JSON（json.RawMessage 不做语法校验，需要主动验证）
	var probe any
	if err := json.Unmarshal(body.Value, &probe); err != nil {
		writeErr(w, http.StatusBadRequest, "value must be valid JSON")
		return
	}
	if err := h.settings.Upsert(r.Context(), key, body.Value, actor); err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	updated, err := h.settings.Get(r.Context(), key)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

// ---------- helpers ----------

func parseUUIDParam(w http.ResponseWriter, r *http.Request, name string) (uuid.UUID, bool) {
	raw := chi.URLParam(r, name)
	id, err := uuid.Parse(raw)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "invalid "+name)
		return uuid.Nil, false
	}
	return id, true
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
