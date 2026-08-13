-- 0007_settings.up.sql
-- 扩展 salvage_settings（已在 0002 创建）：
--   - 加 description / updated_by 两列（设置页 placeholder + 审计追责）
--   - 注入业务默认 KV：状态阈值 / 项目识别三层 / 归档保留 / 扫描默认 / 保护策略
--
-- 不重建表，不删现有数据；重复迁移不覆盖用户改动。

ALTER TABLE salvage_settings
    ADD COLUMN IF NOT EXISTS description TEXT,
    ADD COLUMN IF NOT EXISTS updated_by  TEXT;

-- 预置业务默认值（重复迁移 ON CONFLICT DO NOTHING）
INSERT INTO salvage_settings (key, value, description) VALUES
    -- 状态阈值（天）：影响 active / idle / unhandled 判定
    ('status_thresholds',
     '{"active_days": 14, "idle_days": 60}'::jsonb,
     '项目状态阈值：< active_days 为活跃，< idle_days 为闲置，>= idle_days 为未处理'),

    -- 项目识别：三层兜底（白名单 → 正则 → 黑名单）
    ('project_pattern_regex',
     '"^[a-zA-Z][a-zA-Z0-9_-]{1,30}$"'::jsonb,
     '项目目录命名正则；命中即视为项目（被黑名单否决除外）'),
    ('project_whitelist',
     '[]'::jsonb,
     '项目白名单（最高优先级）；命中即识别为项目'),
    ('project_blacklist',
     '[".snapshots",".zfs","_trash","_archive","temp","tmp","backup",".salvage_trash"]'::jsonb,
     '项目黑名单（最强否决）；命中即排除，覆盖正则与白名单'),

    -- 归档配置
    ('archive_retention_days',
     '7'::jsonb,
     '归档完成后源目录改名保留天数；过期由 sweeper 真删'),

    -- 扫描配置
    ('scan_default_mode',
     '"fast"'::jsonb,
     '默认扫描模式：fast=mtime 探针仅扫脏项目，deep=全量重算 Top5 子目录'),
    ('top_dirs_sample_count',
     '5'::jsonb,
     '详情抽屉展示的 Top N 子目录数量'),

    -- 保护标记
    ('protect_blocks_archive',
     'true'::jsonb,
     '保护标记是否阻止归档（true 则需走强制归档审计流程）')
ON CONFLICT (key) DO NOTHING;
