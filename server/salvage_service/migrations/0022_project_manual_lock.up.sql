-- =====================================================================
-- 0022 · 项目强制锁定(manual lock) · ADR-0016 TODO #1
-- 设计要点：
--   · salvage_project_locks 新增 lane='manual'：用户手动锁定项目，不绑 job
--   · ttl=0（expires_at IS NULL）→ 永久持有，直到显式手动解锁
--   · 与 archive / scavenge lane 正交：手动锁不阻塞工作流锁（UNIQUE 仍是 project+lane）
-- =====================================================================

-- 放开 lane CHECK：扩入 'manual'（0001 内联约束，PG 自动命名为 *_lane_check）
ALTER TABLE salvage_project_locks DROP CONSTRAINT salvage_project_locks_lane_check;
ALTER TABLE salvage_project_locks ADD CONSTRAINT salvage_project_locks_lane_check
    CHECK (lane IN ('archive','scavenge','manual'));
