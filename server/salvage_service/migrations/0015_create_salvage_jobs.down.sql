-- 0015 down · 删除 salvage_jobs 表（含索引与触发器，CASCADE 一并清理）
-- 纯加表的回滚：直接 DROP；老三表数据未被本 migration 触碰，回滚后照常使用。
DROP TABLE IF EXISTS salvage_jobs CASCADE;
