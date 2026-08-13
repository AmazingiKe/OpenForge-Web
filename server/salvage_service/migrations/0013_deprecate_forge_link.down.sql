-- 0013 回滚：清除弃用注释（字段/表本就未删，无需恢复数据）。

COMMENT ON COLUMN salvage_projects.forge_project_id   IS NULL;
COMMENT ON COLUMN salvage_projects.forge_project_code IS NULL;
COMMENT ON COLUMN salvage_projects.link_method        IS NULL;
COMMENT ON COLUMN salvage_projects.link_confidence    IS NULL;
COMMENT ON COLUMN salvage_projects.linked_at          IS NULL;
COMMENT ON COLUMN salvage_projects.linked_by          IS NULL;

COMMENT ON TABLE salvage_link_suggestions IS NULL;
