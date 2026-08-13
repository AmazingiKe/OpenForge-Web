-- 回滚 0011：先收敛 executing 行，再还原五值约束，最后删触发器/索引/进度列
-- executing 是本迁移引入的中间态，回滚时归入 failed（语义：执行被打断）
UPDATE salvage_scavenge_scans SET status = 'failed' WHERE status = 'executing';

ALTER TABLE salvage_scavenge_scans DROP CONSTRAINT IF EXISTS salvage_scavenge_scans_status_check;
ALTER TABLE salvage_scavenge_scans
    ADD CONSTRAINT salvage_scavenge_scans_status_check
    CHECK (status IN ('pending','running','done','failed','cancelled'));

DROP TRIGGER IF EXISTS trg_scavenge_scans_touch ON salvage_scavenge_scans;
DROP INDEX IF EXISTS idx_scavenge_scans_running_updated;

ALTER TABLE salvage_scavenge_scans
    DROP COLUMN IF EXISTS progress_percent,
    DROP COLUMN IF EXISTS units_done,
    DROP COLUMN IF EXISTS units_total,
    DROP COLUMN IF EXISTS unit_label,
    DROP COLUMN IF EXISTS progress_current,
    DROP COLUMN IF EXISTS progress_message;
