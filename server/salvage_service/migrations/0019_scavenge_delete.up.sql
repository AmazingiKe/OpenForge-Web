-- =====================================================================
-- 0019 · 清扫(scavenge)目录删除 · 阶段二：在扫描结果上对目录执行删除
-- 设计要点：
--   · 删除走 salvage_jobs 的 scavenge lane，新增 kind='delete' 与扫描隔离；
--     待删目标路径 / 删除模式(trash/permanent) 沉在 payload.scavenge_delete
--   · 删除粒度到目录(路径)，project_id 可空（沿用阶段一解耦归档的形态）
--   · 软删落各扫描盘自管的 .trash 目录（同卷 rename，零跨盘成本），永久删 RemoveAll
-- =====================================================================

-- 放开 salvage_jobs 约束：scavenge lane 增加 kind='delete'（project_id 可空）
ALTER TABLE salvage_jobs DROP CONSTRAINT salvage_jobs_lane_kind_check;
ALTER TABLE salvage_jobs ADD CONSTRAINT salvage_jobs_lane_kind_check CHECK (
       (lane = 'scan'        AND kind = 'radar_index'              AND salvage_project_id IS NULL)
    OR (lane = 'archive'     AND kind IN ('migrate','source_delete') AND salvage_project_id IS NOT NULL)
    OR (lane = 'scavenge'    AND kind = 'scan'                     AND salvage_project_id IS NOT NULL)
    OR (lane = 'scavenge'    AND kind IN ('shallow','deep'))       -- 目录扫描：path 级，project_id 可空
    OR (lane = 'scavenge'    AND kind = 'delete')                  -- 目录删除：path 级，project_id 可空
    OR (lane = 'composition' AND kind IN ('shallow','deep'))
);
