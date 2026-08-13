-- 0004 down
DROP TRIGGER IF EXISTS trg_salvage_scan_schedules_updated_at ON salvage_scan_schedules;
DROP INDEX IF EXISTS idx_scan_schedules_enabled;
DROP TABLE IF EXISTS salvage_scan_schedules;
