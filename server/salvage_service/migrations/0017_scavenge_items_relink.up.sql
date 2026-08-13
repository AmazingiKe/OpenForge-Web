-- =====================================================================
-- 0017 · salvage_scavenge_items 解除指向 scavenge_scans 的外键
-- 动机：
--   · 清扫任务回填进 salvage_jobs 后，scan_id（id 一一对应）天然指向 jobs.id；
--   · 新任务体系用软删（deleted_at），不再物理删任务行 → 原 ON DELETE CASCADE
--     永不触发；items 是审计证据，必须独立永久留存。
--   · 故降级为无约束普通列（延续 0014「弱关联、盘=真相源」哲学），
--     由应用层按 scan_id 反查，不靠 DB 外键级联。
-- 注意：只移除 schema 约束，不删任何 items 行；scan_id 列与 idx_scavenge_items_scan 保留。
-- =====================================================================

-- 约束名为 0001 未显式命名时 Postgres 生成的隐式默认名，DO 块动态查找兜底环境差异。
DO $$
DECLARE
    con RECORD;
BEGIN
    FOR con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'salvage_scavenge_items'::regclass
          AND contype = 'f'
          AND confrelid = 'salvage_scavenge_scans'::regclass
    LOOP
        EXECUTE format('ALTER TABLE salvage_scavenge_items DROP CONSTRAINT %I', con.conname);
    END LOOP;
END $$;
