-- =====================================================================
-- 0005 · salvage_scan_jobs · 雷达扫描任务表
-- 关联 ADR-0005：长任务采用 Pull 架构 + 多态进度契约
-- 落地计划：server/salvage_service/docs/specs/job-progress-plan.md
-- =====================================================================

CREATE TABLE salvage_scan_jobs (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- 状态机（与 archive lane 共享枚举语义，但物理独立）
    state             TEXT NOT NULL DEFAULT 'running'
                          CHECK (state IN (
                              'queued','running','done','partial','failed','dead','cancelled'
                          )),
    triggered_by      TEXT NOT NULL
                          CHECK (triggered_by IN ('manual','auto_loop','cron')),
    triggered_by_user TEXT,

    -- 通用进度契约（前端只读这 7 列）
    progress_percent  SMALLINT NOT NULL DEFAULT 0
                          CHECK (progress_percent BETWEEN 0 AND 100),
    units_done        BIGINT NOT NULL DEFAULT 0,
    units_total       BIGINT,                        -- NULL = Phase 1 未跑完，总数未知
    unit_label        TEXT NOT NULL DEFAULT 'projects',
    progress_current  TEXT,                          -- 当前正在扫的项目名
    progress_message  TEXT,                          -- 人话描述："已索引 12/47 · 累计 240 GB"

    -- 判活三件套（updated_at 由心跳 goroutine 维护，独立于业务列）
    started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at       TIMESTAMPTZ,

    -- 扫描特定结果（与 indexer.Stats 对齐）
    projects_seen     INTEGER NOT NULL DEFAULT 0,
    projects_new      INTEGER NOT NULL DEFAULT 0,
    projects_update   INTEGER NOT NULL DEFAULT 0,
    errors            INTEGER NOT NULL DEFAULT 0,
    partial_reason    TEXT,
    error_message     TEXT,

    -- lane 特定扩展（active_roots 快照、budget 等）
    payload           JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- 单例锁：scan 是全局任务（无项目维度），同时只能一个 queued/running
CREATE UNIQUE INDEX uniq_running_scan
    ON salvage_scan_jobs ((true))
    WHERE state IN ('queued','running');

-- 历史查询：按开始时间倒序拉最新
CREATE INDEX idx_scan_jobs_started_at_desc
    ON salvage_scan_jobs (started_at DESC);

-- sweep goroutine 用：找停滞的 running 任务
CREATE INDEX idx_scan_jobs_running_updated
    ON salvage_scan_jobs (updated_at)
    WHERE state = 'running';
