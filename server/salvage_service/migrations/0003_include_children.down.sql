-- 0003 down: 移除 include_children 列
ALTER TABLE salvage_archive_targets DROP COLUMN IF EXISTS include_children;
ALTER TABLE salvage_active_roots    DROP COLUMN IF EXISTS include_children;
