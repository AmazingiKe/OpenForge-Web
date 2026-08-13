# Forge Auth Module - v3 Permission Migration (一次性硬删 v2 旧码)
#
# 职责: 把权限模型从 v2 (47 个细粒度码) 切到 v3 (18 个 PAGE.{VIEW|EDIT}).
# 场景: main.py lifespan 钩子, 在 ensure_auth_schema 之后、seed_auth_data 之前调用.
# 可替换性: 全部 v3 老码下线后, 本文件可整体删除.
#
# 决策语义 (B2 硬删, 见 2026-05-25 重构会话):
#   - permissions 表里的 v2 码: DELETE (是 seed 灌入的配置数据, 非业务数据)
#   - role_permissions 关联表里的 v2 绑定: DELETE (本就是关系数据, 角色一变就要重算)
#   - role_authorities 表中 5 个内置角色: 保留不动 (code/name 未变)
#   - user_role_assignments: 保留不动 (用户↔角色绑定不受权限码重命名影响)
#
# 幂等: 多次运行无副作用 (WHERE code IN 命中不到就是 no-op)

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine


# v2 旧权限码: migration 后从 permissions 表中清空
_V2_DEPRECATED_CODES: list[str] = [
    # FLOW
    "FLOW.PROJECT.READ",
    "FLOW.PROJECT.WRITE",
    "FLOW.PROJECT.WRITE_ANY",
    "FLOW.PROJECT.ARCHIVE",
    "FLOW.WORK_UNIT.READ",
    "FLOW.WORK_UNIT.WRITE",
    "FLOW.WORK_UNIT.WRITE_ANY",
    "FLOW.TIMELINE.READ",
    "FLOW.TIMELINE.WRITE",
    "FLOW.VENDOR.READ",
    "FLOW.VENDOR.WRITE",
    # FINANCIAL (整模块下线, 合入 FLOW.FINANCIAL)
    "FINANCIAL.COST.READ",
    "FINANCIAL.COST.EXPORT",
    # SETTINGS 细码 (合入 SETTINGS.{VIEW|EDIT})
    "SETTINGS.USER.READ",
    "SETTINGS.USER.WRITE",
    "SETTINGS.USER.APPROVE",
    "SETTINGS.ROLE.READ",
    "SETTINGS.ROLE.WRITE",
    "SETTINGS.PERMISSION.READ",
    "SETTINGS.PERMISSION.WRITE",
    "SETTINGS.AI_PROVIDER.READ",
    "SETTINGS.AI_PROVIDER.WRITE",
    "SETTINGS.SYSTEM_CONFIG.READ",
    "SETTINGS.SYSTEM_CONFIG.WRITE",
    # ASSET / DCC / AI 整模块下线 (B2 硬删, 页面变登录即访问)
    "ASSET.READ",
    "ASSET.WRITE",
    "DCC.LAUNCH",
    "AI.ANALYSIS.RUN",
]


def migrate_v2_to_v3_permissions() -> None:
    """
    硬删 v2 权限码 + 清理 role_permissions 关联

    执行顺序 (FK 约束):
      1. DELETE FROM role_permissions WHERE permission_id IN (v2 codes)
      2. DELETE FROM permissions       WHERE code          IN (v2 codes)
    """
    with engine.begin() as conn:
        # 表不存在直接跳过 (首次启动 create_all 之前不该被调用; 这里只是兜底)
        permissions_exists = conn.execute(
            text("SELECT to_regclass('public.permissions')")
        ).scalar()
        if not permissions_exists:
            logger.info("v3 migration 跳过: permissions 表尚未创建")
            return

        # 1. 查出待删 v2 码对应的 permission id, 用 id 删 role_permissions
        v2_ids = [
            row[0]
            for row in conn.execute(
                text("SELECT id FROM permissions WHERE code = ANY(:codes)"),
                {"codes": _V2_DEPRECATED_CODES},
            ).all()
        ]
        if not v2_ids:
            logger.info("v3 migration: 未发现 v2 旧码残留, 跳过")
            return

        rp_deleted = conn.execute(
            text("DELETE FROM role_permissions WHERE permission_id = ANY(:ids)"),
            {"ids": v2_ids},
        ).rowcount or 0

        # 2. 删除 permissions 行本身
        p_deleted = conn.execute(
            text("DELETE FROM permissions WHERE code = ANY(:codes)"),
            {"codes": _V2_DEPRECATED_CODES},
        ).rowcount or 0

    logger.info(
        "Auth v3 migration 完成: 删除 role_permissions=%d, permissions=%d (v2 旧码)",
        rp_deleted,
        p_deleted,
    )
