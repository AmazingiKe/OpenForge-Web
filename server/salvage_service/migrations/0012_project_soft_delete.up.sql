-- 0012_project_soft_delete.up.sql
-- 文件夹消失 → 软删 + 宽限生命周期
--
-- 设计立场：盘 = 唯一真相源。扫不到的项目走 present → missing → soft_deleted，
-- 连续扫不到达阈值 / 超宽限期才软删隐藏，绝不硬删（旧数据是生产真实数据）。
-- presence_status（盘上是否存在）与 live_status（最近是否被改动）正交，不复用。

ALTER TABLE salvage_projects
    ADD COLUMN IF NOT EXISTS presence_status TEXT NOT NULL DEFAULT 'present'
        CHECK (presence_status IN ('present', 'missing', 'soft_deleted')),
    -- 首次扫不到的时刻（宽限期计时起点）
    ADD COLUMN IF NOT EXISTS missing_since   TIMESTAMPTZ,
    -- 连续扫不到次数（达 GRACE_SCANS 阈值即软删）
    ADD COLUMN IF NOT EXISTS missing_streak  INTEGER NOT NULL DEFAULT 0,
    -- 软删时刻（可恢复 / 审计）
    ADD COLUMN IF NOT EXISTS soft_deleted_at TIMESTAMPTZ;

-- 部分索引：仅索引非 present 行（绝大多数项目是 present，不进索引；运维查异常态走此索引）
CREATE INDEX IF NOT EXISTS idx_salvage_projects_presence
    ON salvage_projects (presence_status) WHERE presence_status <> 'present';
