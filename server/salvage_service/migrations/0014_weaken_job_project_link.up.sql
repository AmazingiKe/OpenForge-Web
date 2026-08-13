-- 0014_weaken_job_project_link.up.sql
-- 活动 ↔ 归档/清扫 弱关联：降级外键为无约束普通列
--
-- 动机：盘 = 真相源，项目软删/消失不应被 RESTRICT 阻塞；归档/清扫凭证需独立存活、可双向反查。
-- 注意：DROP CONSTRAINT 只移除 schema 约束，不删任何数据行；salvage_project_id 列与其索引
--       (idx_archive_jobs_project / idx_scavenge_scans_project) 全部保留，反查照常。
-- 约束名为 0001 未显式命名时 Postgres 生成的隐式默认名，用 IF EXISTS 兜底防环境差异。

ALTER TABLE salvage_archive_jobs
    DROP CONSTRAINT IF EXISTS salvage_archive_jobs_salvage_project_id_fkey;

ALTER TABLE salvage_scavenge_scans
    DROP CONSTRAINT IF EXISTS salvage_scavenge_scans_salvage_project_id_fkey;
