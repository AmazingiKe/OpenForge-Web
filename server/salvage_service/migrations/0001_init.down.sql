-- 回滚 0001_init.up.sql · 倒序删除，先触发器、再业务表、最后扩展不动（共享）
DROP TRIGGER IF EXISTS trg_salvage_scavenge_scans_updated_at ON salvage_scavenge_scans;
DROP TRIGGER IF EXISTS trg_salvage_archive_jobs_updated_at   ON salvage_archive_jobs;
DROP TRIGGER IF EXISTS trg_salvage_projects_updated_at       ON salvage_projects;
DROP FUNCTION IF EXISTS salvage_set_updated_at();

DROP TABLE IF EXISTS salvage_audit_log;
DROP TABLE IF EXISTS salvage_scavenge_items;
DROP TABLE IF EXISTS salvage_scavenge_scans;
DROP TABLE IF EXISTS salvage_archive_jobs;
DROP TABLE IF EXISTS salvage_project_locks;
DROP TABLE IF EXISTS salvage_link_suggestions;
DROP TABLE IF EXISTS salvage_projects;
-- 不 DROP EXTENSION pgcrypto —— 可能被其他模块依赖
