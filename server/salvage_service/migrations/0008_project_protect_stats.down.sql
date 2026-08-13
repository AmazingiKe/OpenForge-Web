-- 0008_project_protect_stats.down.sql

DROP TABLE IF EXISTS salvage_project_size_history;
DROP TABLE IF EXISTS salvage_project_dir_stats;

ALTER TABLE salvage_projects
    DROP COLUMN IF EXISTS protect_note,
    DROP COLUMN IF EXISTS protected_by,
    DROP COLUMN IF EXISTS protected_at,
    DROP COLUMN IF EXISTS protected;
