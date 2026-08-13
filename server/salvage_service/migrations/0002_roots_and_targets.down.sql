-- 回滚 0002（按依赖逆序）
ALTER TABLE salvage_archive_jobs DROP COLUMN IF EXISTS target_id;
DROP TABLE IF EXISTS salvage_settings;
DROP TABLE IF EXISTS salvage_archive_targets;
DROP TABLE IF EXISTS salvage_active_roots;
