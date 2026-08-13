-- 0026_size_stop_reason.down.sql
ALTER TABLE salvage_projects
    DROP COLUMN IF EXISTS size_stop_reason;
