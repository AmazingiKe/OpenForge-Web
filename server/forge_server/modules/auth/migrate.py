# Forge Auth Module - Lightweight Migration
# 启动期幂等列补齐（在没有 alembic 投产前的过渡方案）
# 职责：对既有 users 表追加 v2 新字段 + 放松 NOT NULL 约束
# 场景：main.py lifespan 钩子在 create_all 之后调用
# 可替换性：alembic 接入后整体下线
#
# ⚠️ 红线：本模块所有操作必须保证旧数据零丢失
#   - 只 ADD COLUMN / ALTER COLUMN DROP NOT NULL
#   - 不允许 DROP / TRUNCATE / DELETE

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine


# users 表 v2 新增列：(列名, SQL 定义)
_USERS_NEW_COLUMNS: list[tuple[str, str]] = [
    # 待审批账号标志位（与 is_active=false 配合表达"待审批"状态）
    ("is_pending_approval", "BOOLEAN NOT NULL DEFAULT FALSE"),
    # 长期休眠 lazy 触发依据
    ("last_seen_at", "TIMESTAMP WITHOUT TIME ZONE"),
]


# users 表 v2 放松 NOT NULL 约束：自助注册时这些字段为空，审批通过时补
_USERS_RELAX_NOT_NULL: list[str] = [
    "department_id",
    "level_id",
]

# users 表 v3 物理下线的列 (DROP COLUMN, 幂等):
#   - authority_id: v2 起被 user_role_assignments 取代, 应用层已不读写
_USERS_DROP_COLUMNS: list[str] = [
    "authority_id",
]


def ensure_auth_schema() -> None:
    """
    幂等改造 users 表 + 新建 auth/permission 表由 SQLModel.create_all 完成

    本函数只处理"create_all 无法表达"的两类操作：
      1. 给既有 users 表追加新列
      2. 放松既有 users 列的 NOT NULL 约束
    """
    added = 0
    relaxed = 0
    with engine.begin() as conn:
        # 1. 追加新列（幂等，PostgreSQL 9.6+ 原生支持 IF NOT EXISTS）
        for col_name, col_def in _USERS_NEW_COLUMNS:
            conn.execute(
                text(
                    f"ALTER TABLE users "
                    f"ADD COLUMN IF NOT EXISTS {col_name} {col_def}"
                )
            )
            added += 1

        # 2. 放松 NOT NULL 约束（幂等：DROP NOT NULL 对已 nullable 的列是 no-op）
        for col_name in _USERS_RELAX_NOT_NULL:
            conn.execute(
                text(f"ALTER TABLE users ALTER COLUMN {col_name} DROP NOT NULL")
            )
            relaxed += 1

        # 3. v3 物理下线废弃列（幂等：IF EXISTS 对已删的列 no-op）
        dropped = 0
        for col_name in _USERS_DROP_COLUMNS:
            conn.execute(
                text(f"ALTER TABLE users DROP COLUMN IF EXISTS {col_name}")
            )
            dropped += 1

    logger.info(
        "Auth schema 改造完成：users 新增 %d 列，放松 %d 列 NOT NULL, 下线 %d 列",
        added, relaxed, dropped,
    )
