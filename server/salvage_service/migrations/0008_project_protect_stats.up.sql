-- 0008_project_protect_stats.up.sql
-- 项目层扩展：保护标记 + Top5 子目录 + size 历史曲线
--
-- 已有的 live_status / salvage_stage / in_use_signals 已覆盖大部分状态枚举：
--   🟢 活跃     ← live_status = 'active'
--   🟡 闲置     ← live_status = 'idle'
--   🟠 未处理   ← 派生 (idle + last_action_at 超阈值 + salvage_stage='untouched')
--   ⚪ 游离     ← salvage_stage = 'orphan_lock'
--   🟣 归档中   ← salvage_stage = 'archiving'
--   ⚫ 已归档   ← salvage_stage IN ('archived','source_deleted')
--   🔴 异常     ← salvage_stage = 'failed'
-- 本迁移只新增「保护标记 + 派生统计」两条主线。

-- ========== 1. 保护标记（仅活跃项目可打，阻止常规归档） ==========
ALTER TABLE salvage_projects
    ADD COLUMN IF NOT EXISTS protected     BOOLEAN     NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS protected_at  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS protected_by  TEXT,
    ADD COLUMN IF NOT EXISTS protect_note  TEXT;

CREATE INDEX IF NOT EXISTS idx_salvage_projects_protected
    ON salvage_projects (protected) WHERE protected = TRUE;

-- ========== 2. salvage_project_dir_stats · Top N 子目录占比快照 ==========
-- 每个项目每轮扫描刷新；通常 5-10 行，不会爆表
-- 用途：详情抽屉里展示"占用最大的子目录"，给你决策信号
CREATE TABLE IF NOT EXISTS salvage_project_dir_stats (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salvage_project_id  UUID NOT NULL REFERENCES salvage_projects(id) ON DELETE CASCADE,

    -- 子目录相对路径（相对 project.path）
    rel_path            TEXT NOT NULL,
    size_bytes          BIGINT NOT NULL DEFAULT 0,
    file_count          INTEGER NOT NULL DEFAULT 0,

    -- 占父级总 size 的百分比（0-10000 万分位，避免浮点）
    size_basis_points   INTEGER NOT NULL DEFAULT 0
                            CHECK (size_basis_points BETWEEN 0 AND 10000),

    captured_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- 同项目同路径只能有一条最新快照
    UNIQUE (salvage_project_id, rel_path)
);

CREATE INDEX IF NOT EXISTS idx_dir_stats_project
    ON salvage_project_dir_stats (salvage_project_id);
CREATE INDEX IF NOT EXISTS idx_dir_stats_project_size
    ON salvage_project_dir_stats (salvage_project_id, size_bytes DESC);

-- ========== 3. salvage_project_size_history · size 时间序列 ==========
-- 每轮扫描追加一条；7 天/30 天/90 天曲线由 API 聚合返回
-- 不强 unique，允许多条同时刻记录（罕见但合法）
CREATE TABLE IF NOT EXISTS salvage_project_size_history (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salvage_project_id  UUID NOT NULL REFERENCES salvage_projects(id) ON DELETE CASCADE,

    size_bytes          BIGINT NOT NULL,
    file_count          INTEGER NOT NULL,
    captured_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_size_history_project_captured
    ON salvage_project_size_history (salvage_project_id, captured_at DESC);
