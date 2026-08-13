-- =====================================================================
-- 0015 · salvage_jobs · 统一任务单基表
-- 关联 ADR-0005 Alt 3：把 scan_jobs / archive_jobs / scavenge_scans 三张
--   独立任务表收口成一张基表，并把 composition 扫描首次纳入任务体系。
-- 设计要点：
--   · lane = 大类(scan/archive/scavenge/composition)，kind = lane 内细分动作
--   · state = 横切生命周期(8 态)，phase = 纵向工序细分(仅 running 期有意义)
--   · 进度契约 7 列与 0005/0006/0011 完全一致，前端只读这 7 列
--   · lane 私有字段一律进 payload JSONB，不为单 lane 加专属列
--   · 纯加表，不动旧数据（遵循"PSQL 零删除"铁律）
-- =====================================================================

CREATE TABLE salvage_jobs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- 分类轴：lane 大类 + kind lane 内细分动作
    lane                TEXT NOT NULL
                            CHECK (lane IN ('scan','archive','scavenge','composition')),
    kind                TEXT NOT NULL,

    -- 关联项目（scan / composition 全局伞行为 NULL；无 FK 约束，延续 0014「盘=真相源」）
    salvage_project_id  UUID,

    -- 统一基础状态机（8 态，横切生命周期）
    state               TEXT NOT NULL DEFAULT 'queued'
                            CHECK (state IN (
                                'queued','running','paused',
                                'done','partial','failed','dead','cancelled'
                            )),
    -- 工序细分副轴（纵向，仅 running 期有意义；取值由 domain.JobPhase 约束，DB 不强校验）
    phase               TEXT,

    triggered_by        TEXT NOT NULL DEFAULT 'manual'
                            CHECK (triggered_by IN ('manual','auto_loop','cron')),
    triggered_by_user   TEXT,

    -- 多态进度契约 7 列（前端唯一读取面，列名/类型对齐 0005/0006/0011）
    progress_percent    SMALLINT NOT NULL DEFAULT 0
                            CHECK (progress_percent BETWEEN 0 AND 100),
    units_done          BIGINT NOT NULL DEFAULT 0,
    units_total         BIGINT,                        -- NULL = 总数未知（Phase 1 未跑完 / walk 场景）
    unit_label          TEXT NOT NULL DEFAULT 'items',
    progress_current    TEXT,                          -- 当前正在处理的对象名
    progress_message    TEXT,                          -- 人话描述

    -- 判活三件套（updated_at 由心跳维护，独立于业务列）
    started_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at         TIMESTAMPTZ,

    -- 终态摘要（通用，跨 lane）
    error_message       TEXT,
    partial_reason      TEXT,

    -- lane 私有字段堆（scan_stats / archive / scavenge / batch_id 等子键）
    payload             JSONB NOT NULL DEFAULT '{}'::jsonb,

    -- 软删除（列表过滤，保留行供审计）
    deleted_at          TIMESTAMPTZ,

    created_by          TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- 复合约束：(lane, kind) 合法组合 + project_id 必填性
    CONSTRAINT salvage_jobs_lane_kind_check CHECK (
           (lane = 'scan'        AND kind = 'radar_index'              AND salvage_project_id IS NULL)
        OR (lane = 'archive'     AND kind IN ('migrate','source_delete') AND salvage_project_id IS NOT NULL)
        OR (lane = 'scavenge'    AND kind = 'scan'                     AND salvage_project_id IS NOT NULL)
        OR (lane = 'composition' AND kind IN ('shallow','deep'))      -- 单项目必填 / scan-all 伞行可空
    )
);

-- ---------------------------------------------------------------------
-- 单例 / 互斥（基表部分唯一索引；archive/scavenge 跨 lane 互斥仍走 salvage_project_locks）
-- ---------------------------------------------------------------------

-- scan 全局单例：同时只能一个 inflight 雷达扫描（替代旧 uniq_running_scan）
CREATE UNIQUE INDEX uniq_inflight_scan
    ON salvage_jobs ((true))
    WHERE lane = 'scan'
      AND state IN ('queued','running','paused')
      AND deleted_at IS NULL;

-- composition 单项目单例：同项目同时只能一个 inflight 构成扫描（替代内存 inflight map）
CREATE UNIQUE INDEX uniq_inflight_composition_project
    ON salvage_jobs (salvage_project_id)
    WHERE lane = 'composition'
      AND salvage_project_id IS NOT NULL
      AND state IN ('queued','running','paused')
      AND deleted_at IS NULL;

-- composition 全局单例：scan-all 伞行（project_id=NULL）同时只能一个 inflight
CREATE UNIQUE INDEX uniq_inflight_composition_all
    ON salvage_jobs ((true))
    WHERE lane = 'composition'
      AND salvage_project_id IS NULL
      AND state IN ('queued','running','paused')
      AND deleted_at IS NULL;

-- ---------------------------------------------------------------------
-- 查询 / sweep 索引
-- ---------------------------------------------------------------------
CREATE INDEX idx_jobs_lane_state   ON salvage_jobs (lane, state) WHERE deleted_at IS NULL;
CREATE INDEX idx_jobs_project      ON salvage_jobs (salvage_project_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_jobs_started_desc ON salvage_jobs (started_at DESC);
CREATE INDEX idx_jobs_lane_latest  ON salvage_jobs (lane, started_at DESC) WHERE deleted_at IS NULL;

-- sweep goroutine 用：找停滞的 inflight 任务
CREATE INDEX idx_jobs_inflight_upd
    ON salvage_jobs (updated_at)
    WHERE state IN ('queued','running','paused');

-- updated_at 自动刷新触发器（函数 touch_updated_at 已由 0006 创建）
CREATE TRIGGER trg_jobs_touch
    BEFORE UPDATE ON salvage_jobs
    FOR EACH ROW
    EXECUTE FUNCTION touch_updated_at();
