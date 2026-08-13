-- 0012_project_soft_delete.down.sql
-- 回滚软删字段（仅 down 用；正常流程不跑，符合「up 只加不删」）

DROP INDEX IF EXISTS idx_salvage_projects_presence;

ALTER TABLE salvage_projects
    DROP COLUMN IF EXISTS soft_deleted_at,
    DROP COLUMN IF EXISTS missing_streak,
    DROP COLUMN IF EXISTS missing_since,
    DROP COLUMN IF EXISTS presence_status;
