-- 0010_excluded_names.up.sql
-- 非项目名称黑名单：手动登记「肯定不是项目」的文件夹名（如 forge_core / Program Files）。
--
-- 生效方式（过滤不删，可逆）：
--   1. indexer 扫描时跳过命中名称（不再 Upsert）
--   2. salvage_projects 列表查询过滤掉命中名称（已误扫入库的行不显示，但保留、不删）
-- 精确名称匹配，大小写不敏感（靠 name_lower 唯一约束）。

CREATE TABLE IF NOT EXISTS salvage_excluded_names (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       TEXT NOT NULL,             -- 原始文件夹名（展示用）
    name_lower TEXT NOT NULL UNIQUE,      -- 小写归一，保证大小写不敏感唯一 + 匹配
    reason     TEXT,                      -- 备注：为什么不是项目
    enabled    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_salvage_excluded_names_enabled
    ON salvage_excluded_names (enabled) WHERE enabled = TRUE;

CREATE TRIGGER trg_salvage_excluded_names_updated_at
    BEFORE UPDATE ON salvage_excluded_names
    FOR EACH ROW EXECUTE FUNCTION salvage_set_updated_at();
