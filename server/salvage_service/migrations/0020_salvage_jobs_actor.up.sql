-- =====================================================================
-- 0020 · salvage_jobs · 操作溯源列
-- 关联 ADR-0016 核心契约 3：任务面板需追溯"谁取消 / 谁暂停 / 谁恢复"。
-- 设计要点：
--   · 纯加列，不动既有数据（遵循"PSQL 零删除"铁律）。
--   · 创建人(created_by) / 触发人(triggered_by_user) 已有，本批仅补三组动作溯源。
--   · resume 语义 = 新建一行从头跑，故 resumed_by/at 记在"被恢复的母行"上，
--     新行通过 payload 回指母行（由 handler 写入），不在此加 FK。
-- =====================================================================

ALTER TABLE salvage_jobs
    ADD COLUMN cancelled_by TEXT,
    ADD COLUMN cancelled_at TIMESTAMPTZ,
    ADD COLUMN paused_by    TEXT,
    ADD COLUMN paused_at    TIMESTAMPTZ,
    ADD COLUMN resumed_by   TEXT,
    ADD COLUMN resumed_at   TIMESTAMPTZ;
