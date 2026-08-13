-- =====================================================================
-- 0011 · salvage_scavenge_scans 补齐多态进度契约列 + executing 状态
-- 关联 ADR-0005：与 salvage_scan_jobs / salvage_archive_jobs 共享进度契约
-- 注意：纯加列 + 约束只扩不缩，不动旧数据（遵循"PSQL 零删除"铁律）
-- =====================================================================

-- 1) 进度契约 6 列（列名/类型与 0005/0006 完全一致）
ALTER TABLE salvage_scavenge_scans
    ADD COLUMN progress_percent  SMALLINT NOT NULL DEFAULT 0
        CHECK (progress_percent BETWEEN 0 AND 100),
    ADD COLUMN units_done        BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN units_total       BIGINT,                              -- NULL = 总数未知（walk 场景）
    ADD COLUMN unit_label        TEXT NOT NULL DEFAULT 'files',
    ADD COLUMN progress_current  TEXT,
    ADD COLUMN progress_message  TEXT;

-- 2) status 枚举扩 'executing'（执行删除期：done → executing → done）
--    0001 里是行内匿名 CHECK，实名由 PG 自动生成，这里按约束定义动态查找后重建
DO $$
DECLARE
    con RECORD;
BEGIN
    FOR con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'salvage_scavenge_scans'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%status =%'
    LOOP
        EXECUTE format('ALTER TABLE salvage_scavenge_scans DROP CONSTRAINT %I', con.conname);
    END LOOP;
END $$;

ALTER TABLE salvage_scavenge_scans
    ADD CONSTRAINT salvage_scavenge_scans_status_check
    CHECK (status IN ('pending','running','executing','done','failed','cancelled'));

-- 3) updated_at 自动刷新触发器（函数 touch_updated_at 已由 0006 创建）
CREATE TRIGGER trg_scavenge_scans_touch
    BEFORE UPDATE ON salvage_scavenge_scans
    FOR EACH ROW
    EXECUTE FUNCTION touch_updated_at();

-- 4) sweep goroutine 用：找停滞的 running / executing 扫描
CREATE INDEX IF NOT EXISTS idx_scavenge_scans_running_updated
    ON salvage_scavenge_scans (updated_at)
    WHERE status IN ('running','executing');
