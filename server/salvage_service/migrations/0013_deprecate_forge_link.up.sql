-- 0013 废弃 forge 关联（"游离"概念）
-- 策略：仅打弃用注释，字段与 salvage_link_suggestions 表物理保留（历史数据零丢失）。
-- 背景：项目以「盘 = 唯一真相源」重构，不再判断 forge 主系统是否登记此 code。
-- 注意：本迁移不 DROP、不 DELETE，只加 COMMENT。

COMMENT ON COLUMN salvage_projects.forge_project_id   IS 'DEPRECATED 2026-06: forge 关联已停用，字段保留仅作历史数据';
COMMENT ON COLUMN salvage_projects.forge_project_code IS 'DEPRECATED 2026-06: forge 关联已停用，字段保留仅作历史数据';
COMMENT ON COLUMN salvage_projects.link_method        IS 'DEPRECATED 2026-06: forge 关联已停用，字段保留仅作历史数据';
COMMENT ON COLUMN salvage_projects.link_confidence    IS 'DEPRECATED 2026-06: forge 关联已停用，字段保留仅作历史数据';
COMMENT ON COLUMN salvage_projects.linked_at          IS 'DEPRECATED 2026-06: forge 关联已停用，字段保留仅作历史数据';
COMMENT ON COLUMN salvage_projects.linked_by          IS 'DEPRECATED 2026-06: forge 关联已停用，字段保留仅作历史数据';

COMMENT ON TABLE salvage_link_suggestions IS 'DEPRECATED 2026-06: forge 模糊关联建议已停用，整表保留仅作历史数据';
