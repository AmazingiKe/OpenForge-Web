-- 0010_excluded_names.down.sql
-- 回滚黑名单表（仅本迁移新增，不触碰其它数据）。
DROP TABLE IF EXISTS salvage_excluded_names;
