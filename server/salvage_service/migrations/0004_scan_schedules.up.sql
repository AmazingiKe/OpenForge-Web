-- =====================================================================
-- 0004: 扫描代理体（cron 调度）
--  salvage_scan_schedules：用户定义的定时扫描计划
--    cron_expr 为标准 5 字段 cron（分 时 日 月 周）
--    scope='all'    -> 扫描所有 enabled active_roots
--    scope='subset' -> 仅扫描 scope_root_ids 内的根（伏笔；当前 scheduler 不消费）
-- =====================================================================

CREATE TABLE salvage_scan_schedules (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name           TEXT NOT NULL,
    cron_expr      TEXT NOT NULL,
    scope          TEXT NOT NULL DEFAULT 'all',
    scope_root_ids UUID[] NOT NULL DEFAULT '{}',
    enabled        BOOLEAN NOT NULL DEFAULT TRUE,
    last_run_at    TIMESTAMPTZ,
    next_run_at    TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_scan_schedules_enabled ON salvage_scan_schedules (enabled);

CREATE TRIGGER trg_salvage_scan_schedules_updated_at
    BEFORE UPDATE ON salvage_scan_schedules
    FOR EACH ROW EXECUTE FUNCTION salvage_set_updated_at();
