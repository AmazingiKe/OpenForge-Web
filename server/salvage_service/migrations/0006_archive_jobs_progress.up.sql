-- =====================================================================
-- 0006 · salvage_archive_jobs 补齐多态进度契约列
-- 关联 ADR-0005：与 salvage_scan_jobs 共享前端 useJobProgress hook 契约
-- 注意：纯加列，不动旧数据（遵循"PSQL 零删除"铁律）
-- 现有 progress JSONB 字段保留，作为 lane 特定原料堆（与 payload 同义）
-- 现有 updated_at 字段保留，无需重建
-- =====================================================================

ALTER TABLE salvage_archive_jobs
    ADD COLUMN progress_percent  SMALLINT NOT NULL DEFAULT 0
        CHECK (progress_percent BETWEEN 0 AND 100),
    ADD COLUMN units_done        BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN units_total       BIGINT,                              -- NULL = 总字节未知
    ADD COLUMN unit_label        TEXT NOT NULL DEFAULT 'bytes',
    ADD COLUMN progress_current  TEXT,
    ADD COLUMN progress_message  TEXT;

-- updated_at 自动刷新触发器（应用层应主动写，触发器作兜底；不会双写，BEFORE UPDATE 是最后一道闸）
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_archive_jobs_touch
    BEFORE UPDATE ON salvage_archive_jobs
    FOR EACH ROW
    EXECUTE FUNCTION touch_updated_at();

-- 同样给 scan_jobs 装上触发器，统一行为
CREATE TRIGGER trg_scan_jobs_touch
    BEFORE UPDATE ON salvage_scan_jobs
    FOR EACH ROW
    EXECUTE FUNCTION touch_updated_at();

-- sweep goroutine 用：找停滞的 running archive 任务
CREATE INDEX IF NOT EXISTS idx_archive_jobs_running_updated
    ON salvage_archive_jobs (updated_at)
    WHERE status IN ('locked','scanning','migrating','verifying','source_deleting');
