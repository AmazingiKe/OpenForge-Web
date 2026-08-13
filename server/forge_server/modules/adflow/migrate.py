# Forge AdFlow Module - Lightweight Migration
# 启动期幂等列补齐（在没有 alembic 投产前的过渡方案）
# 职责：对既有表追加新字段，不影响首次部署
# 场景：main.py lifespan 钩子在 create_all 之后调用
# 可替换性：alembic 接入后整体下线

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine


# 列定义：{表名: [(列名, SQL 类型 + 默认 + NULL 约束), ...]}
# 集中维护，便于审阅；新增列时仅追加一行
_ADFLOW_COLUMNS: dict[str, list[tuple[str, str]]] = {
    "adflow_projects": [
        ("project_type", "VARCHAR NOT NULL DEFAULT 'live-action'"),
        ("project_type_id", "VARCHAR"),
        ("color_theme", "VARCHAR NOT NULL DEFAULT 'gray'"),
    ],
    "adflow_tags": [
        ("project_type", "VARCHAR NOT NULL DEFAULT 'live-action'"),
        ("code", "VARCHAR"),
    ],
    "adflow_tasks": [
        ("row_group_id", "VARCHAR"),
    ],
}


def ensure_adflow_columns() -> None:
    """对 adflow_* 表幂等追加新列（PostgreSQL 9.6+ 原生支持 IF NOT EXISTS）"""
    total = 0
    with engine.begin() as conn:
        for table, columns in _ADFLOW_COLUMNS.items():
            for col_name, col_def in columns:
                conn.execute(
                    text(
                        f"ALTER TABLE {table} "
                        f"ADD COLUMN IF NOT EXISTS {col_name} {col_def}"
                    )
                )
                total += 1
    logger.info("AdFlow 列补齐完成（共 %d 列）", total)
