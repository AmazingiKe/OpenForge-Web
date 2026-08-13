-- =====================================================================
-- 0023 · 项目体积完整性标记(size_complete)
-- 设计要点：
--   · indexer 用 SMB walk 量 size，受单项目/整轮预算限制，大项目可能测不全
--   · size_complete 标记 size_bytes 是否为「完整测量」：
--       indexer 完整量完 → true；indexer 超时只更新活性 → false；
--       composition 深扫（NAS 原生 listdir，精确）→ true
--   · 存量行默认 true，首轮新扫描自然修正；前端据此标注「未测全」引导手动深扫
-- =====================================================================

ALTER TABLE salvage_projects
    ADD COLUMN size_complete BOOLEAN NOT NULL DEFAULT true;
