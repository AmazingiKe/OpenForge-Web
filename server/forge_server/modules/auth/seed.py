# Forge Auth Module - Seed (v4)
# 启动期幂等数据灌入
# 职责：注入预置角色 + 角色权限映射 (权限点本身已由 guard.sync_permissions_from_registry 自动注册)
# 场景：main.py run_lightweight_migrations, 必须在 sync_permissions_from_registry 之后调用
#       (角色映射按 code 反查 permission id, 依赖 sync 已写入)
# 可替换性：is_system=true 的记录由本文件管控，禁止手工删除
#
# v4 模型 (策略表驱动重构):
#   - 权限点唯一事实源 = 路由 guarded_router 声明, seed 不再维护 _PERMISSIONS 手写清单
#   - 行级 ownership 进权限层: role_permissions.scope (ALL/OWN), 判定走 authz.can
#   - SUPER_ADMIN "*" = seed 期展开为全部 active 权限点 (scope=ALL), 非运行期通配;
#     新增资源后靠"每次启动重跑 + ON CONFLICT DO NOTHING 补插"自动获得新码
#
# 角色管理开放 (方案 A) 后的映射灌入语义:
#   - _ROLE_PERMISSIONS 只是"出厂默认值": 仅在角色本次启动首次创建时灌入
#   - 已存在的角色 (含内置) 不再补插映射 → 管理员在矩阵 UI 摘掉的权限重启不复活
#   - 唯一例外 SUPER_ADMIN: 每次启动补插 "*" 展开集 (新资源码自动到手; 它本身锁死, 复活是预期)
#   - 推论: 新增资源权限码, 非 SUPER_ADMIN 角色需管理员在矩阵 UI 手动勾选
#
# ⚠️ 红线: 所有 INSERT 必须幂等 (ON CONFLICT DO NOTHING / SELECT-then-INSERT);
#         已存在的记录不修改 (管理员后台调过的 scope 不被覆盖); 不删除任何数据

import uuid

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine
from forge_server.modules.auth.constants import (
    PERM_ADFLOW_EDIT,
    PERM_ADFLOW_VIEW,
    PERM_FLOW_FINANCIAL_EDIT,
    PERM_FLOW_FINANCIAL_VIEW,
    PERM_FLOW_PROJECTS_EDIT,
    PERM_FLOW_PROJECTS_VIEW,
    PERM_FLOW_STATUS_TEAM_VIEW,
    PERM_FLOW_STATUS_VIEW,
    PERM_FLOW_TEAM_EDIT,
    PERM_FLOW_TEAM_VIEW,
    PERM_FLOW_TIMELINE_EDIT,
    PERM_FLOW_TIMELINE_VIEW,
    PERM_FLOW_VENDORS_EDIT,
    PERM_FLOW_VENDORS_VIEW,
    PERM_FLOW_WORK_UNITS_EDIT,
    PERM_FLOW_WORK_UNITS_VIEW,
    PERM_SETTINGS_EDIT,
    PERM_SETTINGS_VIEW,
    ROLE_ARTIST,
    ROLE_PRODUCER,
    ROLE_PROJECT_MANAGER,
    ROLE_SUPER_ADMIN,
    ROLE_VIEWER,
    SCOPE_ALL,
)


# ============================================================
# 预置角色
# 格式: (code, name, note)
# ============================================================

_ROLES: list[tuple[str, str, str]] = [
    (ROLE_SUPER_ADMIN, "超级管理员", "全部权限"),
    (ROLE_PROJECT_MANAGER, "项目经理", "全 FLOW + 全 FINANCIAL + ADFLOW"),
    (ROLE_PRODUCER, "制片", "全 FLOW (VENDORS 只读) + FINANCIAL 只读"),
    (ROLE_ARTIST, "艺术家", "新注册默认: 状态/时间线/任务只读"),
    (ROLE_VIEWER, "访客", "全只读"),
]


# ============================================================
# 角色 ↔ 权限映射 v4 (出厂默认值, 角色首建才灌; 之后以矩阵 UI 为准)
# {role_code: [permission_code, ...]}
# "*" 表示全部 active 权限点; 新插行 scope 一律 ALL, OWN 由矩阵 UI 后台调
# ============================================================

_ROLE_PERMISSIONS: dict[str, list[str]] = {
    ROLE_SUPER_ADMIN: ["*"],
    ROLE_PROJECT_MANAGER: [
        PERM_FLOW_PROJECTS_VIEW, PERM_FLOW_PROJECTS_EDIT,
        PERM_FLOW_WORK_UNITS_VIEW, PERM_FLOW_WORK_UNITS_EDIT,
        PERM_FLOW_TIMELINE_VIEW, PERM_FLOW_TIMELINE_EDIT,
        PERM_FLOW_VENDORS_VIEW, PERM_FLOW_VENDORS_EDIT,
        PERM_FLOW_FINANCIAL_VIEW, PERM_FLOW_FINANCIAL_EDIT,
        PERM_FLOW_TEAM_VIEW, PERM_FLOW_TEAM_EDIT,
        PERM_FLOW_STATUS_VIEW, PERM_FLOW_STATUS_TEAM_VIEW,
        PERM_ADFLOW_VIEW, PERM_ADFLOW_EDIT,
        # PM 不直接掌 SETTINGS, 由 SUPER_ADMIN 管账号/角色
    ],
    ROLE_PRODUCER: [
        PERM_FLOW_PROJECTS_VIEW, PERM_FLOW_PROJECTS_EDIT,
        PERM_FLOW_WORK_UNITS_VIEW, PERM_FLOW_WORK_UNITS_EDIT,
        PERM_FLOW_TIMELINE_VIEW, PERM_FLOW_TIMELINE_EDIT,
        PERM_FLOW_VENDORS_VIEW,                # 仅看, 不改价
        PERM_FLOW_FINANCIAL_VIEW,              # 仅看
        PERM_FLOW_TEAM_VIEW,
        PERM_FLOW_STATUS_VIEW, PERM_FLOW_STATUS_TEAM_VIEW,
    ],
    ROLE_ARTIST: [
        # 新注册默认: 仅个人状态视图 (无团队视图) + 时间线只读 + 任务只读
        PERM_FLOW_STATUS_VIEW,
        PERM_FLOW_TIMELINE_VIEW,
        PERM_FLOW_WORK_UNITS_VIEW,
    ],
    ROLE_VIEWER: [
        PERM_FLOW_PROJECTS_VIEW,
        PERM_FLOW_WORK_UNITS_VIEW,
        PERM_FLOW_TIMELINE_VIEW,
        PERM_FLOW_VENDORS_VIEW,
        PERM_FLOW_FINANCIAL_VIEW,
        PERM_FLOW_TEAM_VIEW,
        PERM_FLOW_STATUS_VIEW, PERM_FLOW_STATUS_TEAM_VIEW,
    ],
}


def seed_auth_data() -> None:
    """
    幂等写入角色、角色权限映射

    实现要点:
      - role_authorities: code 列未带 UNIQUE 约束, 用 SELECT-then-INSERT 防重复
      - role_permissions 灌入分两档 (防"矩阵摘权重启复活"):
          * SUPER_ADMIN: 每次启动补插 "*" 展开集 (ON CONFLICT DO NOTHING, 自动获得新资源码)
          * 其余角色: 仅本次启动新建的角色才灌出厂默认映射 (首建才灌)
      - "*" 展开源 = permissions 表 active 行 (sync 之后跑)
    """
    role_inserted = 0
    map_inserted = 0
    # 本次启动新建的角色 code 集合: 只有这些角色才灌出厂默认映射
    roles_created_this_boot: set[str] = set()

    with engine.begin() as conn:
        # 1. 灌角色 (code 列不带 UNIQUE, 用 SELECT-then-INSERT 幂等)
        for sort_idx, (code, name, note) in enumerate(_ROLES):
            existing = conn.execute(
                text("SELECT id FROM role_authorities WHERE code = :c"),
                {"c": code},
            ).first()
            if existing:
                continue
            conn.execute(
                text(
                    "INSERT INTO role_authorities (id, code, name, note, sort, is_active, is_system) "
                    "VALUES (:id, :code, :name, :note, :sort, TRUE, TRUE)"
                ),
                {
                    "id": str(uuid.uuid4()),
                    "code": code,
                    "name": name,
                    "note": note,
                    "sort": sort_idx,
                },
            )
            role_inserted += 1
            roles_created_this_boot.add(code)

        # 2. 灌角色 ↔ 权限映射: 按 code 反查当前 id, 不假设 ID 格式
        role_id_by_code = {
            row[1]: row[0]
            for row in conn.execute(
                text("SELECT id, code FROM role_authorities WHERE code IS NOT NULL")
            ).all()
        }
        perm_id_by_code = {
            row[1]: row[0]
            for row in conn.execute(
                text("SELECT id, code FROM permissions WHERE is_active = TRUE")
            ).all()
        }
        # SUPER_ADMIN "*" = 全部 active 权限点 (registry 同步后的最新集合)
        all_active_perm_ids = list(perm_id_by_code.values())

        for role_code, perm_codes in _ROLE_PERMISSIONS.items():
            # 防复活: 非 SUPER_ADMIN 的已存在角色不再补插 (矩阵 UI 的改动是事实, seed 只管出厂)
            if role_code != ROLE_SUPER_ADMIN:
                if role_code not in roles_created_this_boot:
                    continue

            role_id_val = role_id_by_code.get(role_code)
            if not role_id_val:
                logger.warning("seed: 角色 %s 未在 DB, 跳过映射", role_code)
                continue

            if perm_codes == ["*"]:
                perm_ids = all_active_perm_ids
            else:
                perm_ids = []
                for pc in perm_codes:
                    pid = perm_id_by_code.get(pc)
                    if pid:
                        perm_ids.append(pid)
                    else:
                        logger.warning("seed: 权限码 %s 未注册 (路由未声明?), 跳过", pc)

            for pid in perm_ids:
                result = conn.execute(
                    text(
                        "INSERT INTO role_permissions (role_id, permission_id, scope) "
                        "VALUES (:rid, :pid, :scope) "
                        "ON CONFLICT (role_id, permission_id) DO NOTHING"
                    ),
                    {"rid": role_id_val, "pid": pid, "scope": SCOPE_ALL},
                )
                map_inserted += (result.rowcount or 0)

    logger.info(f"Auth seed v4 完成 (本次新增): 角色={role_inserted} 映射={map_inserted}")
