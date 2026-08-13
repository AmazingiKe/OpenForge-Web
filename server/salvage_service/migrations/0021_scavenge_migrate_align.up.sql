-- =====================================================================
-- 0021 · 清扫(scavenge)整理面板 · 阶段三：目录迁移 + 扫描对齐
-- 设计要点：
--   · 整理面板新增两类 path 级动作，复用 salvage_jobs 的 scavenge lane：
--       - kind='dir_migrate'：把扫描结果集内的目录迁移到目标根（同卷 rename / 跨卷 copy）
--       - kind='align'      ：按活动项目构成快照补齐归档现状缺失的子目录（复用迁移）
--   · 两种 kind 均 path 级，salvage_project_id 可空（沿用阶段一/二解耦归档的形态）
--   · 待迁目标 / 目标根沉在 payload.scavenge_migrate；与扫描/删除子键隔离
-- =====================================================================

-- 放开 salvage_jobs 约束：scavenge lane 增加 kind in ('dir_migrate','align')（project_id 可空）
ALTER TABLE salvage_jobs DROP CONSTRAINT salvage_jobs_lane_kind_check;
ALTER TABLE salvage_jobs ADD CONSTRAINT salvage_jobs_lane_kind_check CHECK (
       (lane = 'scan'        AND kind = 'radar_index'              AND salvage_project_id IS NULL)
    OR (lane = 'archive'     AND kind IN ('migrate','source_delete') AND salvage_project_id IS NOT NULL)
    OR (lane = 'scavenge'    AND kind = 'scan'                     AND salvage_project_id IS NOT NULL)
    OR (lane = 'scavenge'    AND kind IN ('shallow','deep'))               -- 目录扫描：path 级，project_id 可空
    OR (lane = 'scavenge'    AND kind = 'delete')                          -- 目录删除：path 级，project_id 可空
    OR (lane = 'scavenge'    AND kind IN ('dir_migrate','align'))          -- 目录迁移 / 扫描对齐：path 级，project_id 可空
    OR (lane = 'composition' AND kind IN ('shallow','deep'))
);
