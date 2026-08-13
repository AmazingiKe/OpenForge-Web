-- =====================================================================
-- Salvage Service 初始化 schema
-- 共享 forge 主库 (dcp_forge_pipeline)，物理表前缀 salvage_* 隔离
-- 工具: golang-migrate (https://github.com/golang-migrate/migrate)
-- =====================================================================

-- UUID 生成扩展（gen_random_uuid()），PostgreSQL 13+ 内置 pgcrypto
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------
-- salvage_projects · 雷达核心实体
-- 来源: 文件系统扫描；与 forge.projects 通过 link 字段软关联
-- ---------------------------------------------------------------------
CREATE TABLE salvage_projects (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- 文件系统锚点（扫描唯一标识，UNIQUE）
    path            TEXT NOT NULL UNIQUE,
    active_root     TEXT NOT NULL,
    display_name    TEXT NOT NULL,

    -- 雷达快照字段（每轮 Indexer 刷新）
    size_bytes      BIGINT  NOT NULL DEFAULT 0,
    file_count      INTEGER NOT NULL DEFAULT 0,
    dir_count       INTEGER NOT NULL DEFAULT 0,
    latest_mtime    TIMESTAMPTZ,
    has_marker      BOOLEAN NOT NULL DEFAULT FALSE,

    -- 状态机
    live_status     TEXT NOT NULL DEFAULT 'idle'
                        CHECK (live_status IN ('active','observing','idle','in_use')),
    salvage_stage   TEXT NOT NULL DEFAULT 'untouched'
                        CHECK (salvage_stage IN (
                            'untouched','scavenging','scavenged',
                            'archiving','archived','source_deleted',
                            'failed','orphan_lock'
                        )),
    in_use_signals  JSONB NOT NULL DEFAULT '[]'::jsonb,

    -- ⭐ Link 层 —— 与 forge.projects 软关联（可空，孤儿项目允许存在）
    forge_project_id    UUID,
    forge_project_code  TEXT,
    link_method         TEXT CHECK (link_method IN ('path','code','manual','fuzzy')),
    link_confidence     REAL CHECK (link_confidence BETWEEN 0 AND 1),
    linked_at           TIMESTAMPTZ,
    linked_by           TEXT,

    -- 审计
    last_scanned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_action_at  TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_salvage_projects_path             ON salvage_projects (path);
CREATE INDEX idx_salvage_projects_active_root      ON salvage_projects (active_root);
CREATE INDEX idx_salvage_projects_live_status      ON salvage_projects (live_status);
CREATE INDEX idx_salvage_projects_salvage_stage    ON salvage_projects (salvage_stage);
CREATE INDEX idx_salvage_projects_forge_id         ON salvage_projects (forge_project_id);
CREATE INDEX idx_salvage_projects_forge_code       ON salvage_projects (forge_project_code);

-- ---------------------------------------------------------------------
-- salvage_link_suggestions · 模糊匹配建议（人工裁决用）
-- 不污染主表 link 字段；置信度 0.6~0.85 的候选在此排队
-- ---------------------------------------------------------------------
CREATE TABLE salvage_link_suggestions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salvage_project_id  UUID NOT NULL REFERENCES salvage_projects(id) ON DELETE CASCADE,
    forge_project_id    UUID NOT NULL,
    forge_project_code  TEXT,
    forge_project_name  TEXT,
    match_reason        TEXT NOT NULL,            -- 'pinyin' / 'edit_distance' / ...
    confidence          REAL NOT NULL CHECK (confidence BETWEEN 0 AND 1),
    status              TEXT NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending','accepted','rejected')),
    decided_by          TEXT,
    decided_at          TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_link_suggestions_salvage ON salvage_link_suggestions (salvage_project_id);
CREATE INDEX idx_link_suggestions_status  ON salvage_link_suggestions (status);

-- ---------------------------------------------------------------------
-- salvage_project_locks · 项目级互斥锁（lane 字段防 archive + scavenge 同时操作）
-- ---------------------------------------------------------------------
CREATE TABLE salvage_project_locks (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salvage_project_id  UUID NOT NULL REFERENCES salvage_projects(id) ON DELETE CASCADE,
    lane                TEXT NOT NULL CHECK (lane IN ('archive','scavenge')),
    job_id              UUID,                      -- 关联 archive_jobs.id 或 scavenge_scans.id
    owner               TEXT NOT NULL,
    reason              TEXT,
    acquired_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at          TIMESTAMPTZ,               -- TTL；NULL = 永久持有直到显式释放
    -- 业务约束: 同一 project 同一时刻只能有一把 lane 锁
    UNIQUE (salvage_project_id, lane)
);

CREATE INDEX idx_locks_project ON salvage_project_locks (salvage_project_id);
CREATE INDEX idx_locks_expires ON salvage_project_locks (expires_at);

-- ---------------------------------------------------------------------
-- salvage_archive_jobs · 归档任务（骨架，业务字段后续按状态机扩展）
-- ---------------------------------------------------------------------
CREATE TABLE salvage_archive_jobs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salvage_project_id  UUID NOT NULL REFERENCES salvage_projects(id) ON DELETE RESTRICT,

    -- 11 态状态机
    status              TEXT NOT NULL DEFAULT 'pending'
                            CHECK (status IN (
                                'pending','locked','scanning','migrating','verifying',
                                'archived','source_deleting','source_deleted',
                                'failed','paused','cancelled'
                            )),

    source_path         TEXT NOT NULL,
    target_path         TEXT,
    manifest_path       TEXT,                      -- archive manifest JSON 落盘位置
    scan_passed         BOOLEAN,
    error               TEXT,
    progress            JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_by          TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at          TIMESTAMPTZ,
    finished_at         TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_archive_jobs_project   ON salvage_archive_jobs (salvage_project_id);
CREATE INDEX idx_archive_jobs_status    ON salvage_archive_jobs (status);
CREATE INDEX idx_archive_jobs_created   ON salvage_archive_jobs (created_at DESC);

-- ---------------------------------------------------------------------
-- salvage_scavenge_scans · 清扫扫描会话（一次扫描产生一个 scan）
-- ---------------------------------------------------------------------
CREATE TABLE salvage_scavenge_scans (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salvage_project_id  UUID NOT NULL REFERENCES salvage_projects(id) ON DELETE RESTRICT,

    status              TEXT NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending','running','done','failed','cancelled')),

    rules_version       TEXT,                      -- 规则文件 hash / 版本号
    delete_mode         TEXT NOT NULL DEFAULT 'quarantine'
                            CHECK (delete_mode IN ('trash','quarantine','hard')),
    stats               JSONB NOT NULL DEFAULT '{}'::jsonb,
    error               TEXT,

    created_by          TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at          TIMESTAMPTZ,
    finished_at         TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_scavenge_scans_project ON salvage_scavenge_scans (salvage_project_id);
CREATE INDEX idx_scavenge_scans_status  ON salvage_scavenge_scans (status);
CREATE INDEX idx_scavenge_scans_created ON salvage_scavenge_scans (created_at DESC);

-- ---------------------------------------------------------------------
-- salvage_scavenge_items · 文件级扫描结果（大表，按 scan_id 分区候选）
-- 实际删除/隔离/审批结果都关联到此
-- ---------------------------------------------------------------------
CREATE TABLE salvage_scavenge_items (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scan_id         UUID NOT NULL REFERENCES salvage_scavenge_scans(id) ON DELETE CASCADE,

    path            TEXT NOT NULL,
    size_bytes      BIGINT NOT NULL DEFAULT 0,
    item_type       TEXT NOT NULL CHECK (item_type IN ('file','dir')),

    -- 分类器输出
    classify_label  TEXT,
    classify_reason TEXT,
    confidence      REAL NOT NULL DEFAULT 0 CHECK (confidence BETWEEN 0 AND 1),

    -- 审批 / 执行流转（同一 row 三阶段）
    approval_status TEXT NOT NULL DEFAULT 'pending'
                        CHECK (approval_status IN ('pending','approved','rejected','executed','failed','skipped')),
    approved_by     TEXT,
    approved_at     TIMESTAMPTZ,

    execution_result TEXT,                        -- 'deleted' / 'quarantined' / 'trashed' / 'error'
    executed_at      TIMESTAMPTZ,
    executed_error   TEXT,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_scavenge_items_scan       ON salvage_scavenge_items (scan_id);
CREATE INDEX idx_scavenge_items_approval   ON salvage_scavenge_items (approval_status);
CREATE INDEX idx_scavenge_items_classify   ON salvage_scavenge_items (classify_label);
CREATE INDEX idx_scavenge_items_confidence ON salvage_scavenge_items (confidence);

-- ---------------------------------------------------------------------
-- salvage_audit_log · 通用审计（lane / event / payload）
-- ---------------------------------------------------------------------
CREATE TABLE salvage_audit_log (
    id                  BIGSERIAL PRIMARY KEY,
    occurred_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    actor               TEXT,
    lane                TEXT CHECK (lane IN ('radar','archive','scavenge','system')),
    event_type          TEXT NOT NULL,            -- 'job_created' / 'lock_acquired' / 'link_resolved' / ...
    salvage_project_id  UUID,
    related_id          UUID,                     -- job_id / scan_id / lock_id 通用
    payload             JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX idx_audit_occurred  ON salvage_audit_log (occurred_at DESC);
CREATE INDEX idx_audit_project   ON salvage_audit_log (salvage_project_id);
CREATE INDEX idx_audit_event     ON salvage_audit_log (event_type);
CREATE INDEX idx_audit_lane      ON salvage_audit_log (lane);

-- ---------------------------------------------------------------------
-- updated_at 自动维护触发器（仅给业务表，audit_log 不可变）
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION salvage_set_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_salvage_projects_updated_at
    BEFORE UPDATE ON salvage_projects
    FOR EACH ROW EXECUTE FUNCTION salvage_set_updated_at();

CREATE TRIGGER trg_salvage_archive_jobs_updated_at
    BEFORE UPDATE ON salvage_archive_jobs
    FOR EACH ROW EXECUTE FUNCTION salvage_set_updated_at();

CREATE TRIGGER trg_salvage_scavenge_scans_updated_at
    BEFORE UPDATE ON salvage_scavenge_scans
    FOR EACH ROW EXECUTE FUNCTION salvage_set_updated_at();
