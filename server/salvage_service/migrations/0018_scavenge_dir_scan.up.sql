-- =====================================================================
-- 0018 · 清扫(scavenge)目录扫描重做 · 阶段一：扫描 + 目录结构
-- 设计要点：
--   · 新清扫解耦「归档项目」实体 —— 直接对任意文件夹路径扫描分析
--   · 走 salvage_jobs 的 scavenge lane，用 kind in ('shallow','deep') 与旧
--     kind='scan' 隔离；浅深扫的目标路径 / 模式沉在 payload.scavenge
--   · 产物按「目录级摘要」存 salvage_scavenge_dirs（不到文件粒度）
--   · 旧 scavenge（文件级 items + 归档绑定）暂留，待新链路完整后阶段三删除
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) 放开 salvage_jobs 约束：scavenge lane 支持目录扫描（shallow/deep），
--    且这两种 kind 的 salvage_project_id 可空（解耦归档项目核心）
-- ---------------------------------------------------------------------
ALTER TABLE salvage_jobs DROP CONSTRAINT salvage_jobs_lane_kind_check;
ALTER TABLE salvage_jobs ADD CONSTRAINT salvage_jobs_lane_kind_check CHECK (
       (lane = 'scan'        AND kind = 'radar_index'              AND salvage_project_id IS NULL)
    OR (lane = 'archive'     AND kind IN ('migrate','source_delete') AND salvage_project_id IS NOT NULL)
    OR (lane = 'scavenge'    AND kind = 'scan'                     AND salvage_project_id IS NOT NULL)
    OR (lane = 'scavenge'    AND kind IN ('shallow','deep'))       -- 目录扫描：path 级，project_id 可空
    OR (lane = 'composition' AND kind IN ('shallow','deep'))
);

-- ---------------------------------------------------------------------
-- 2) 目录摘要表：每行 = 一个目录节点（颗粒度到目录，不到文件）
-- ---------------------------------------------------------------------
CREATE TABLE salvage_scavenge_dirs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- 归属扫描会话（salvage_jobs lane='scavenge' kind in shallow/deep）
    scan_id             UUID NOT NULL REFERENCES salvage_jobs(id) ON DELETE CASCADE,

    -- 目录树结构 + 版本/模式识别基础
    path                TEXT NOT NULL,                 -- 目录绝对路径
    parent_path         TEXT,                          -- 父目录路径（根为 NULL）
    name                TEXT NOT NULL,                 -- 目录名（版本号/模式匹配用）
    depth               INT  NOT NULL,                 -- 相对扫描根的层级（根=0）

    -- 体量
    size_bytes          BIGINT NOT NULL DEFAULT 0,     -- 含子树总大小
    file_count          BIGINT NOT NULL DEFAULT 0,     -- 含子树总文件数

    -- 构成（深扫填：{ext: {bytes, count}}；浅扫留空）
    ext_composition     JSONB NOT NULL DEFAULT '{}'::jsonb,

    -- 时间
    modified_at         TIMESTAMPTZ,                   -- 目录自身修改时间
    latest_child_mtime  TIMESTAMPTZ,                   -- 子树内最新活动时间（"多久没动"更准）
    created_at_fs       TIMESTAMPTZ,                   -- 文件系统创建时间（Windows syscall；其它平台 NULL）

    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 按扫描会话拉目录树；带 depth 便于浅层优先查询
CREATE INDEX idx_scavenge_dirs_scan       ON salvage_scavenge_dirs (scan_id);
CREATE INDEX idx_scavenge_dirs_scan_depth ON salvage_scavenge_dirs (scan_id, depth);
-- 按大小排序找占空间大户
CREATE INDEX idx_scavenge_dirs_size       ON salvage_scavenge_dirs (scan_id, size_bytes DESC);
