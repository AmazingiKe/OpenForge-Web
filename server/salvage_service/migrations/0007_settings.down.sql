-- 0007_settings.down.sql
-- 仅回滚本次迁移加的列，不删 salvage_settings 表本体（属于 0002）

ALTER TABLE salvage_settings
    DROP COLUMN IF EXISTS updated_by,
    DROP COLUMN IF EXISTS description;
