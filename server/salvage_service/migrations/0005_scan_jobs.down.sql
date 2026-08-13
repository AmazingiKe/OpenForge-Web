-- 回滚 0005：删除 salvage_scan_jobs 及其索引
-- 注意：CASCADE 不会拉到外部表（本表无外键被引用）
DROP TABLE IF EXISTS salvage_scan_jobs;
