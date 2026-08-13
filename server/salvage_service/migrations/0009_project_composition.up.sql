-- 0009_project_composition.up.sql
-- 项目构成扫描结果存储。
--
-- 维度落点：
--   文件类型分布  → 主表 file_type_breakdown JSONB（[]{ext,category,bytes,count}）
--   多层目录树    → 主表 dir_tree JSONB（限深快照，前端 sunburst/tree 下钻）
--   Top N 子目录  → 复用 salvage_project_dir_stats（0008 已建）
--   size 时间曲线 → 复用 salvage_project_size_history（0008 已建）
-- 本迁移只补主表三列（只加不删，不触碰任何既有数据）。

ALTER TABLE salvage_projects
    ADD COLUMN IF NOT EXISTS file_type_breakdown    JSONB,
    ADD COLUMN IF NOT EXISTS dir_tree               JSONB,
    ADD COLUMN IF NOT EXISTS composition_scanned_at TIMESTAMPTZ;
