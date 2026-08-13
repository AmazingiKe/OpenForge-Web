-- =====================================================================
-- 0022 down · 回退 manual lane
-- 注意：回退前须清掉残留的 manual 锁，否则旧 CHECK 无法重建
-- =====================================================================

DELETE FROM salvage_project_locks WHERE lane = 'manual';

ALTER TABLE salvage_project_locks DROP CONSTRAINT salvage_project_locks_lane_check;
ALTER TABLE salvage_project_locks ADD CONSTRAINT salvage_project_locks_lane_check
    CHECK (lane IN ('archive','scavenge'));
