# Forge API - System Module - Permissions Router
# 权限点字典只读列表 + 角色权限绑定 CRUD (v4 矩阵 UI 数据源, 带 scope)
#
# 职责: 暴露 permissions 全量 / 单角色权限集(带 scope) / 角色权限批量替换
# 场景: 设置页 "角色权限管理" 矩阵 UI (RolePermissionManager)
# 可替换性:
#   - 权限点本身由路由 registry 启动期自动注册, 外部只读
#   - 绑定关系由本路由 PUT 全量覆盖; scope 档位定义在 auth/constants.py
#   - 旧 payload (permission_ids) 兼容一个发布周期, 之后删除

from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlmodel import Session, select

from forge_server.core.database import get_session
from forge_server.modules.auth.constants import ROLE_SUPER_ADMIN, SCOPE_ALL, SCOPE_OWN
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.system.models import (
    Permission,
    RoleAuthority,
    RolePermission,
)

# v4 资源声明式: GET 自动挂 SETTINGS.VIEW, PUT 自动挂 SETTINGS.EDIT (与旧 _READ_DEP/_WRITE_DEP 等价)
router = guarded_router("SETTINGS", label="系统设置")


class PermissionItem(BaseModel):
    id: str
    code: str
    name: str
    module: str
    action: str
    note: str | None = None
    is_system: bool
    supports_own_scope: bool


class RolePermissionEntry(BaseModel):
    """角色持有的一个权限点 + scope 档位"""
    permission_id: str
    scope: str


class RolePermissionsPayload(BaseModel):
    """
    全量替换某角色的权限集 (前端矩阵保存)

    - items: v4 结构 (带 scope)
    - permission_ids: 旧结构兼容入口 (视为全 ALL), 一个发布周期后删除
    """
    items: list[RolePermissionEntry] | None = None
    permission_ids: list[str] | None = None


@router.get("", response_model=list[PermissionItem])
def list_permissions(session: Session = Depends(get_session)):
    """权限点全量 (软停的废码不下发, 矩阵 UI 不渲染)"""
    rows = session.exec(
        select(Permission)
        .where(Permission.is_active == True)  # noqa: E712
        .order_by(Permission.module, Permission.code)
    ).all()
    return [
        PermissionItem(
            id=r.id, code=r.code, name=r.name, module=r.module,
            action=r.action, note=r.note, is_system=r.is_system,
            supports_own_scope=r.supports_own_scope,
        )
        for r in rows
    ]


@router.get("/roles/{role_id}", response_model=list[RolePermissionEntry])
def get_role_permission_entries(role_id: str, session: Session = Depends(get_session)):
    """返回角色拥有的全部 (permission_id, scope) 列表"""
    role = session.get(RoleAuthority, role_id)
    if not role:
        raise HTTPException(status_code=404, detail="角色未找到")
    rows = session.exec(
        select(RolePermission.permission_id, RolePermission.scope)
        .where(RolePermission.role_id == role_id)
    ).all()
    return [RolePermissionEntry(permission_id=r[0], scope=r[1]) for r in rows]


@router.put("/roles/{role_id}", response_model=list[RolePermissionEntry])
def set_role_permissions(
    role_id: str,
    payload: RolePermissionsPayload,
    session: Session = Depends(get_session),
):
    """
    全量替换角色权限 (前端矩阵保存的语义):
      - 仅 SUPER_ADMIN 锁死 (动它会失去权限管理入口); 其余内置角色开放矩阵编辑,
        seed 只灌出厂默认值且首建才灌, 后台改动不会被启动复活
      - 先 DELETE 当前绑定, 再 INSERT 新集合 (单事务)
      - scope 仅允许 ALL / OWN; OWN 仅当该权限点 supports_own_scope=TRUE
      - SUPER_ADMIN 的 "*" 语义在 seed 层处理, 此 API 仅管 role_permissions 行
    """
    role = session.get(RoleAuthority, role_id)
    if not role:
        raise HTTPException(status_code=404, detail="角色未找到")
    if role.code == ROLE_SUPER_ADMIN:
        raise HTTPException(
            status_code=403,
            detail="超级管理员角色已锁定, 权限不可修改",
        )

    # 新旧 payload 归一: 旧 permission_ids 视为全 ALL
    if payload.items is not None:
        entries = payload.items
    elif payload.permission_ids is not None:
        entries = [
            RolePermissionEntry(permission_id=pid, scope=SCOPE_ALL)
            for pid in payload.permission_ids
        ]
    else:
        raise HTTPException(status_code=400, detail="items 与 permission_ids 至少传一个")

    # 同一 permission_id 重复传 = 前端 bug, 快速失败
    seen_ids = set()
    for entry in entries:
        if entry.permission_id in seen_ids:
            raise HTTPException(status_code=400, detail=f"permission_id 重复: {entry.permission_id}")
        seen_ids.add(entry.permission_id)

    # 校验 permission_id 存在 + scope 合法性
    if entries:
        perm_rows = session.exec(
            select(Permission).where(Permission.id.in_(list(seen_ids)))
        ).all()
        perm_by_id = {p.id: p for p in perm_rows}
        invalid = [pid for pid in seen_ids if pid not in perm_by_id]
        if invalid:
            raise HTTPException(status_code=400, detail=f"以下 permission_id 不存在: {invalid}")

        for entry in entries:
            if entry.scope not in (SCOPE_ALL, SCOPE_OWN):
                raise HTTPException(status_code=400, detail=f"非法 scope: {entry.scope}")
            if entry.scope == SCOPE_OWN and not perm_by_id[entry.permission_id].supports_own_scope:
                raise HTTPException(
                    status_code=400,
                    detail=f"权限点 {perm_by_id[entry.permission_id].code} 不支持 OWN 档",
                )

    # 单事务: 先清, 再灌
    session.exec(
        text("DELETE FROM role_permissions WHERE role_id = :rid"),
        params={"rid": role_id},
    )
    for entry in entries:
        session.add(RolePermission(
            role_id=role_id,
            permission_id=entry.permission_id,
            scope=entry.scope,
        ))
    session.commit()

    return entries
