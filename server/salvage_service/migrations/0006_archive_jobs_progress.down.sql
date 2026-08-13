-- 回滚 0006：先删触发器，再删函数（被两张表共享），最后删进度列
DROP TRIGGER IF EXISTS trg_archive_jobs_touch ON salvage_archive_jobs;
DROP TRIGGER IF EXISTS trg_scan_jobs_touch ON salvage_scan_jobs;
DROP FUNCTION IF EXISTS touch_updated_at();

DROP INDEX IF EXISTS idx_archive_jobs_running_updated;

ALTER TABLE salvage_archive_jobs
    DROP COLUMN IF EXISTS progress_percent,
    DROP COLUMN IF EXISTS units_done,
    DROP COLUMN IF EXISTS units_total,
    DROP COLUMN IF EXISTS unit_label,
    DROP COLUMN IF EXISTS progress_current,
    DROP COLUMN IF EXISTS progress_message;
