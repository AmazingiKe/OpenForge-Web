-- =====================================================================
-- Salvage 配置表化（迁移 0002）
-- 把 env 中的 ACTIVE_ROOTS / ARCHIVE_TARGET_ROOT 提升到 DB
--  - salvage_active_roots   ：主活动项目根（伏笔多条；MVP 单根靠 salvage_settings.primary_active_root_id）
--  - salvage_archive_targets：归档目标根（多条，可设默认、可软删）
--  - salvage_settings        ：通用 KV 表，承载单值业务设置
--  - salvage_archive_jobs   ：新增 target_id（FK → salvage_archive_targets）
-- =====================================================================

-- ---------------------------------------------------------------------
-- salvage_active_roots
-- ---------------------------------------------------------------------
CREATE TABLE salvage_active_roots (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    path         TEXT NOT NULL UNIQUE,
    label        TEXT,
    enabled      BOOLEAN NOT NULL DEFAULT TRUE,
    last_seen_at TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_salvage_active_roots_enabled ON salvage_active_roots (enabled);

CREATE TRIGGER trg_salvage_active_roots_updated_at
    BEFORE UPDATE ON salvage_active_roots
    FOR EACH ROW EXECUTE FUNCTION salvage_set_updated_at();

-- ---------------------------------------------------------------------
-- salvage_archive_targets
-- ---------------------------------------------------------------------
CREATE TABLE salvage_archive_targets (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    path         TEXT NOT NULL,
    label        TEXT,
    enabled      BOOLEAN NOT NULL DEFAULT TRUE,
    is_default   BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen_at TIMESTAMPTZ,
    deleted_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- path 仅在未删除时唯一（partial unique index）
CREATE UNIQUE INDEX uniq_salvage_archive_targets_path_alive
    ON salvage_archive_targets (path)
    WHERE deleted_at IS NULL;

-- is_default 仅允许一条 = TRUE
CREATE UNIQUE INDEX uniq_salvage_archive_targets_default
    ON salvage_archive_targets (is_default)
    WHERE is_default = TRUE AND deleted_at IS NULL;

CREATE INDEX idx_salvage_archive_targets_enabled ON salvage_archive_targets (enabled);

CREATE TRIGGER trg_salvage_archive_targets_updated_at
    BEFORE UPDATE ON salvage_archive_targets
    FOR EACH ROW EXECUTE FUNCTION salvage_set_updated_at();

-- ---------------------------------------------------------------------
-- salvage_settings (KV)
-- key 业务约定:
--   primary_active_root_id : UUID 字符串，指向 salvage_active_roots.id
-- ---------------------------------------------------------------------
CREATE TABLE salvage_settings (
    key         TEXT PRIMARY KEY,
    value       JSONB NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_salvage_settings_updated_at
    BEFORE UPDATE ON salvage_settings
    FOR EACH ROW EXECUTE FUNCTION salvage_set_updated_at();

-- ---------------------------------------------------------------------
-- salvage_archive_jobs.target_id
-- 新增可空外键；存量 job 保持 NULL（target_path 字段仍生效）
-- ---------------------------------------------------------------------
ALTER TABLE salvage_archive_jobs
    ADD COLUMN target_id UUID
        REFERENCES salvage_archive_targets(id) ON DELETE RESTRICT;

CREATE INDEX idx_archive_jobs_target ON salvage_archive_jobs (target_id);
