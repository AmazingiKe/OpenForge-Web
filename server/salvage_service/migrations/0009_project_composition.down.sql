-- 0009_project_composition.down.sql
-- 仅回滚本迁移新增的主表列；不触碰 dir_stats / size_history（属 0008）与任何业务数据。

ALTER TABLE salvage_projects
    DROP COLUMN IF EXISTS composition_scanned_at,
    DROP COLUMN IF EXISTS dir_tree,
    DROP COLUMN IF EXISTS file_type_breakdown;
