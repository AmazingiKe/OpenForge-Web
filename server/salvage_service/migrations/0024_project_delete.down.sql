-- 回滚 0024：收回 scavenge lane 的 project_delete kind（恢复 0021 版约束）
ALTER TABLE salvage_jobs DROP CONSTRAINT salvage_jobs_lane_kind_check;
ALTER TABLE salvage_jobs ADD CONSTRAINT salvage_jobs_lane_kind_check CHECK (
       (lane = 'scan'        AND kind = 'radar_index'              AND salvage_project_id IS NULL)
    OR (lane = 'archive'     AND kind IN ('migrate','source_delete') AND salvage_project_id IS NOT NULL)
    OR (lane = 'scavenge'    AND kind = 'scan'                     AND salvage_project_id IS NOT NULL)
    OR (lane = 'scavenge'    AND kind IN ('shallow','deep'))
    OR (lane = 'scavenge'    AND kind = 'delete')
    OR (lane = 'scavenge'    AND kind IN ('dir_migrate','align'))
    OR (lane = 'composition' AND kind IN ('shallow','deep'))
);
