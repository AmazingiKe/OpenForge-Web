# Forge Auth Module - v4 Scope Migration (策略表驱动: scope 列 + 权限点生命周期列)
#
# 职责: 给 RBAC 表补 v4 新列, 全部 ADD COLUMN IF NOT EXISTS 带默认值, 存量零回填
#   - role_permissions.scope          : 'ALL'(默认) / 'OWN', 行级所有权进权限矩阵
#   - permissions.is_active           : 权限码软停标记 (路由 registry 不再声明的码停用不删)
#   - permissions.supports_own_scope  : 该权限点是否支持 OWN 档 (矩阵 UI 据此渲染三态/两态)
# 场景: main.py run_lightweight_migrations, 在 migrate_v2_to_v3 之后、
#       sync_permissions_from_registry 之前调用 (sync 写入依赖这三列)
# 可替换性: v4 模型全面落地后本文件保留 (幂等 no-op), 不可删 (新环境首启仍需建列)
#
# 铁律: 只加列不删数据 (旧数据是生产真实数据)

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine


def migrate_v4_scope() -> None:
    """role_permissions 加 scope / permissions 加 is_active + supports_own_scope (幂等)"""
    with engine.begin() as conn:
        # 表不存在直接跳过 (首启 create_all 之前不该被调用; 这里只是兜底)
        permissions_exists = conn.execute(
            text("SELECT to_regclass('public.permissions')")
        ).scalar()
        if not permissions_exists:
            logger.info("v4 scope migration 跳过: permissions 表尚未创建")
            return

        conn.execute(text(
            "ALTER TABLE role_permissions "
            "ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'ALL'"
        ))
        conn.execute(text(
            "ALTER TABLE permissions "
            "ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE"
        ))
        conn.execute(text(
            "ALTER TABLE permissions "
            "ADD COLUMN IF NOT EXISTS supports_own_scope BOOLEAN NOT NULL DEFAULT FALSE"
        ))

    logger.info("Auth v4 scope migration 完成: role_permissions.scope / permissions.{is_active, supports_own_scope}")
