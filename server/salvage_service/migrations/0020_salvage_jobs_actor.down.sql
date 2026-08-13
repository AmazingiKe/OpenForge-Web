-- 0020 down · 回滚操作溯源列
ALTER TABLE salvage_jobs
    DROP COLUMN IF EXISTS cancelled_by,
    DROP COLUMN IF EXISTS cancelled_at,
    DROP COLUMN IF EXISTS paused_by,
    DROP COLUMN IF EXISTS paused_at,
    DROP COLUMN IF EXISTS resumed_by,
    DROP COLUMN IF EXISTS resumed_at;
