# Forge Flow Module - Lightweight Migration
# 启动期幂等迁移（在没有 alembic 投产前的过渡方案）
# 职责：给 work_time_links 追加 UI 布局列 + 回填旧 timeline_layout_prefs 数据（ADR-0009）
# 场景：main.py lifespan 钩子在 create_all 之后调用
# 可替换性：alembic 接入后整体下线
#
# ⚠️ 红线：本模块所有操作必须保证旧数据零丢失
#   - 只 ADD COLUMN / UPDATE 回填
#   - 不允许 DROP / TRUNCATE / DELETE（timeline_layout_prefs 表保留不删）

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine


# work_time_links 表 ADR-0009 新增列：(列名, SQL 定义)
# 布局从 per-unit 的 timeline_layout_prefs 影子表下沉到 per-bar 的 link
_LINK_LAYOUT_COLUMNS: list[tuple[str, str]] = [
    ("row_index", "INTEGER"),                       # 持久化行号，空则前端兜底排布
    ("is_pinned", "BOOLEAN NOT NULL DEFAULT FALSE"),  # 置顶
    ("is_hidden", "BOOLEAN NOT NULL DEFAULT FALSE"),  # 隐藏
    ("version", "INTEGER NOT NULL DEFAULT 1"),        # 布局写入乐观锁
]


def ensure_flow_schema() -> None:
    """
    幂等迁移 work_time_links 表：追加布局列 + 回填旧布局偏好

    本函数只处理 create_all 无法表达的两类操作：
      1. 给既有 work_time_links 表追加布局列
      2. 把旧 timeline_layout_prefs 的 row_index/is_pinned/is_hidden
         回填到对应 work_unit 的「首条」link（对齐旧 per-unit 单行语义）
    """
    with engine.begin() as conn:
        # 1. 追加布局列（幂等，PostgreSQL 9.6+ 原生支持 IF NOT EXISTS）
        for col_name, col_def in _LINK_LAYOUT_COLUMNS:
            conn.execute(
                text(
                    f"ALTER TABLE work_time_links "
                    f"ADD COLUMN IF NOT EXISTS {col_name} {col_def}"
                )
            )

        # 2. 回填旧布局：每个 work_unit 的首条 link 继承其 timeline_layout_pref
        #    - 仅回填 row_index 仍为空的 link，幂等可重复执行
        #    - 首条 = 该 unit 下 created_at 最早的 link
        #    - timeline_layout_prefs 表本身原样保留（零删除铁律）
        has_pref_table = conn.execute(
            text(
                "SELECT 1 FROM information_schema.tables "
                "WHERE table_name = 'timeline_layout_prefs'"
            )
        ).first()
        if has_pref_table:
            conn.execute(
                text(
                    """
                    UPDATE work_time_links AS l
                    SET row_index = p.row_index,
                        is_pinned = COALESCE(p.is_pinned, FALSE),
                        is_hidden = COALESCE(p.is_hidden, FALSE)
                    FROM timeline_layout_prefs AS p
                    WHERE p.work_unit_id = l.work_unit_id
                      AND p.is_active = TRUE
                      AND l.row_index IS NULL
                      AND l.id = (
                          SELECT l2.id FROM work_time_links AS l2
                          WHERE l2.work_unit_id = l.work_unit_id
                          ORDER BY l2.created_at ASC NULLS LAST, l2.id ASC
                          LIMIT 1
                      )
                    """
                )
            )

    logger.info("数据库迁移：work_time_links 布局列已补齐并回填（ADR-0009）")


# work_units 复合索引名: 支撑 "按项目取去重 code list" 读端
_WORK_UNIT_CODE_INDEX = "ix_work_units_project_id_code"


def ensure_work_unit_code_index() -> None:
    """
    幂等迁移 work_units 表：补 (project_id, code) 复合索引

    用途：项目维度的 code list 读端 (过滤 project_id + distinct/排序 code)。
    只 CREATE INDEX IF NOT EXISTS，不动任何数据。
    """
    with engine.begin() as conn:
        conn.execute(
            text(
                f"CREATE INDEX IF NOT EXISTS {_WORK_UNIT_CODE_INDEX} "
                f"ON work_units (project_id, code)"
            )
        )
    logger.info("数据库迁移：work_units (project_id, code) 复合索引已就绪")


# time_spans 半天网格约束名（ADR-0014）
_GRID_CHECK_NAME = "time_spans_half_day_grid_check"

# 网格条件：起/止时刻必须落在标准半天暗号上（UTC，毫秒精度）
_GRID_CHECK_SQL = (
    "start_at::time IN ('00:00:00', '12:00:00') "
    "AND end_at::time IN ('11:59:59.999', '23:59:59.999')"
)


def ensure_time_span_grid_check() -> None:
    """
    幂等迁移 time_spans 表：加半天网格 CHECK 约束（ADR-0014 第三道防线）

    自排序保护：存量仍有未归一行时跳过并告警（先跑
    scripts/server/forge_server/flow/normalize_time_span_grid.py --apply），
    归一完成后的下一次启动自动加上；只 ADD CONSTRAINT，不动任何数据。
    """
    with engine.begin() as conn:
        exists = conn.execute(
            text(
                "SELECT 1 FROM information_schema.table_constraints "
                "WHERE table_name = 'time_spans' "
                "AND constraint_name = :name"
            ),
            {"name": _GRID_CHECK_NAME},
        ).first()
        if exists:
            return

        off_grid = conn.execute(
            text(f"SELECT COUNT(*) FROM time_spans WHERE NOT ({_GRID_CHECK_SQL})")
        ).scalar()
        if off_grid and off_grid > 0:
            logger.warning(
                f"数据库迁移：time_spans 仍有 {off_grid} 行未归一到半天网格，"
                f"跳过 CHECK 约束；请先执行 normalize_time_span_grid.py --apply（ADR-0014）"
            )
            return

        conn.execute(
            text(
                f"ALTER TABLE time_spans "
                f"ADD CONSTRAINT {_GRID_CHECK_NAME} CHECK ({_GRID_CHECK_SQL})"
            )
        )
        logger.info("数据库迁移：time_spans 半天网格 CHECK 约束已生效（ADR-0014）")
