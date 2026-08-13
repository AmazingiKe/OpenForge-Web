-- =====================================================================
-- 0016 · 三张老任务表回填进 salvage_jobs
-- 关联 ADR-0005 Alt 3：scan_jobs / archive_jobs / scavenge_scans → salvage_jobs
-- 铁律：
--   · PSQL 零删除 —— 只 INSERT，不动老表任何行；老表数据是生产真实数据。
--   · 主键沿用 —— salvage_jobs.id 直接复用老表各自 id（UUID 不撞），
--     使 scavenge_items.scan_id / project_locks.job_id 无需重映射。
--   · 幂等 —— 全部 WHERE NOT EXISTS(by id)，可安全重跑补增量。
-- 单例索引安全前提：
--   · scan 旧表 uniq_running_scan 已保证 inflight ≤ 1 行；
--   · composition 老表无数据（从不录任务）；
--   · archive/scavenge 不走基表唯一索引（跨 lane 互斥仍由 salvage_project_locks 表锁）。
--   故本回填不会触发 uniq_inflight_* 冲突。
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) scan_jobs → jobs（lane='scan', kind='radar_index'，全局无 project）
--    state 已是 8 基态子集（无 paused），直接搬；扫描统计沉入 payload.scan_stats。
-- ---------------------------------------------------------------------
INSERT INTO salvage_jobs (
    id, lane, kind, salvage_project_id, state, phase,
    triggered_by, triggered_by_user,
    progress_percent, units_done, units_total, unit_label, progress_current, progress_message,
    started_at, updated_at, finished_at,
    error_message, partial_reason,
    payload, deleted_at, created_by, created_at
)
SELECT
    s.id, 'scan', 'radar_index', NULL, s.state, NULL,
    s.triggered_by, s.triggered_by_user,
    s.progress_percent, s.units_done, s.units_total, s.unit_label, s.progress_current, s.progress_message,
    s.started_at, s.updated_at, s.finished_at,
    s.error_message, s.partial_reason,
    s.payload || jsonb_build_object('scan_stats', jsonb_build_object(
        'projects_seen',   s.projects_seen,
        'projects_new',    s.projects_new,
        'projects_update', s.projects_update,
        'errors',          s.errors
    )),
    NULL, NULL, s.started_at                    -- scan 表无 created_at，用 started_at 兜底
FROM salvage_scan_jobs s
WHERE NOT EXISTS (SELECT 1 FROM salvage_jobs j WHERE j.id = s.id);

-- ---------------------------------------------------------------------
-- 2) archive_jobs → jobs（lane='archive', kind='migrate'，项目级）
--    历史一行涵盖 migrate→清源全过程，无法追溯拆成独立 source_delete 行；
--    整体映射为 migrate，原始 status 存 payload.archive.legacy_status 保审计精度。
-- ---------------------------------------------------------------------
INSERT INTO salvage_jobs (
    id, lane, kind, salvage_project_id, state, phase,
    triggered_by, triggered_by_user,
    progress_percent, units_done, units_total, unit_label, progress_current, progress_message,
    started_at, updated_at, finished_at,
    error_message, partial_reason,
    payload, deleted_at, created_by, created_at
)
SELECT
    a.id, 'archive', 'migrate', a.salvage_project_id,
    CASE a.status
        WHEN 'pending'         THEN 'queued'
        WHEN 'locked'          THEN 'running'
        WHEN 'scanning'        THEN 'running'
        WHEN 'migrating'       THEN 'running'
        WHEN 'verifying'       THEN 'running'
        WHEN 'source_deleting' THEN 'running'
        WHEN 'archived'        THEN 'done'
        WHEN 'source_deleted'  THEN 'done'
        WHEN 'failed'          THEN 'failed'
        WHEN 'paused'          THEN 'paused'
        WHEN 'cancelled'       THEN 'cancelled'
        ELSE 'failed'                            -- 防御：未知态归 failed，不丢行
    END,
    CASE
        WHEN a.status IN ('locked','scanning','migrating','verifying','source_deleting')
            THEN a.status
        ELSE NULL
    END,
    'manual', NULL,                             -- archive 表无 triggered_by；归档恒手动
    a.progress_percent, a.units_done, a.units_total, a.unit_label, a.progress_current, a.progress_message,
    COALESCE(a.started_at, a.created_at), a.updated_at, a.finished_at,
    a.error, NULL,
    jsonb_build_object('archive', jsonb_build_object(
        'source_path',     a.source_path,
        'target_path',     a.target_path,
        'manifest_path',   a.manifest_path,
        'scan_passed',     a.scan_passed,
        'legacy_status',   a.status,
        'legacy_progress', a.progress
    )),
    NULL, a.created_by, a.created_at
FROM salvage_archive_jobs a
WHERE NOT EXISTS (SELECT 1 FROM salvage_jobs j WHERE j.id = a.id);

-- ---------------------------------------------------------------------
-- 3) scavenge_scans → jobs（lane='scavenge', kind='scan'，项目级）
--    executing 从 state 降到 phase；规则/统计沉入 payload.scavenge。
-- ---------------------------------------------------------------------
INSERT INTO salvage_jobs (
    id, lane, kind, salvage_project_id, state, phase,
    triggered_by, triggered_by_user,
    progress_percent, units_done, units_total, unit_label, progress_current, progress_message,
    started_at, updated_at, finished_at,
    error_message, partial_reason,
    payload, deleted_at, created_by, created_at
)
SELECT
    sc.id, 'scavenge', 'scan', sc.salvage_project_id,
    CASE sc.status
        WHEN 'pending'   THEN 'queued'
        WHEN 'running'   THEN 'running'
        WHEN 'executing' THEN 'running'
        WHEN 'done'      THEN 'done'
        WHEN 'failed'    THEN 'failed'
        WHEN 'cancelled' THEN 'cancelled'
        ELSE 'failed'
    END,
    CASE sc.status
        WHEN 'executing' THEN 'executing'
        WHEN 'running'   THEN 'scanning'
        ELSE NULL
    END,
    'manual', NULL,
    sc.progress_percent, sc.units_done, sc.units_total, sc.unit_label, sc.progress_current, sc.progress_message,
    COALESCE(sc.started_at, sc.created_at), sc.updated_at, sc.finished_at,
    sc.error, NULL,
    jsonb_build_object('scavenge', jsonb_build_object(
        'rules_version', sc.rules_version,
        'delete_mode',   sc.delete_mode,
        'stats',         sc.stats,
        'legacy_status', sc.status
    )),
    NULL, sc.created_by, sc.created_at
FROM salvage_scavenge_scans sc
WHERE NOT EXISTS (SELECT 1 FROM salvage_jobs j WHERE j.id = sc.id);
