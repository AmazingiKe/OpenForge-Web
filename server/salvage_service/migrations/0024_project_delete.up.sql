-- =====================================================================
-- 0024 · 活动项目删除（回收站）
-- 设计要点：
--   · 雷达面板新增「删除活动项目」动作：五道护栏（深扫凭证 / 未锁定 / 非使用中
--     / confirm_name / 移入回收站而非物理删）后移入活动根 .salvage_trash
--   · 复用 salvage_jobs 的 scavenge lane：kind='project_delete'，project_id 必填
--   · 源路径 / 回收站落点沉在 payload.project_delete 子键
-- =====================================================================

-- 放开 salvage_jobs 约束：scavenge lane 增加 kind='project_delete'（project_id 必填）
ALTER TABLE salvage_jobs DROP CONSTRAINT salvage_jobs_lane_kind_check;
ALTER TABLE salvage_jobs ADD CONSTRAINT salvage_jobs_lane_kind_check CHECK (
       (lane = 'scan'        AND kind = 'radar_index'              AND salvage_project_id IS NULL)
    OR (lane = 'archive'     AND kind IN ('migrate','source_delete') AND salvage_project_id IS NOT NULL)
    OR (lane = 'scavenge'    AND kind = 'scan'                     AND salvage_project_id IS NOT NULL)
    OR (lane = 'scavenge'    AND kind IN ('shallow','deep'))               -- 目录扫描：path 级，project_id 可空
    OR (lane = 'scavenge'    AND kind = 'delete')                          -- 目录删除：path 级，project_id 可空
    OR (lane = 'scavenge'    AND kind IN ('dir_migrate','align'))          -- 目录迁移 / 扫描对齐：path 级，project_id 可空
    OR (lane = 'scavenge'    AND kind = 'project_delete' AND salvage_project_id IS NOT NULL) -- 活动项目删除（回收站）
    OR (lane = 'composition' AND kind IN ('shallow','deep'))
);
