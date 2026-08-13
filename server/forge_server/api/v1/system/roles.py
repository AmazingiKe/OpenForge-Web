# Forge API - System Module - Roles Router
# 角色 CRUD (含内置角色保护)
#
# 职责: 角色定义的增删改查; 配套权限矩阵 (permissions.py) 完成角色管理闭环
# 场景: 设置页 "权限管理" 内嵌的角色条 (新建/改名/删除)
# 可替换性:
#   - 锁定语义: SUPER_ADMIN 全锁; 其余内置角色 (is_system) 可改基础信息但不可删;
#     code / is_system 创建后不可变 (schema 层已剥离, 见 RoleAuthorityUpdate)
#   - code 唯一性: 业务层查重 (与 seed 的 SELECT-then-INSERT 同款, 表无 UNIQUE 约束)
#   - 删除策略: active 绑定 → 409; 仅历史绑定 → 软删 is_active=FALSE (审计 FK 不炸); 无引用 → 硬删

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List, Optional

from forge_server.core.database import get_session
from forge_server.modules.auth.constants import ROLE_SUPER_ADMIN
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.system.models import (
    RoleAuthority,
    RolePermission,
    UserRoleAssignment,
)
from forge_server.modules.system.schemas import (
    RoleAuthorityCreate, RoleAuthorityUpdate, RoleAuthorityResponse
)

# v4: 读端 auth_only (登录即可, 全员消费的基础数据); 写归 SETTINGS.EDIT (guarded_router 自动挂)
router = guarded_router("SETTINGS", label="系统设置")


def _normalize_role_code(raw_code: Optional[str]) -> str:
    """code 必填校验 + 统一大写 (code 是权限体系的寻址锚点, 不允许空白/大小写歧义)"""
    if raw_code is None:
        raise HTTPException(status_code=400, detail="角色 code 必填")
    cleaned = raw_code.strip().upper()
    if not cleaned:
        raise HTTPException(status_code=400, detail="角色 code 不能为空白")
    return cleaned


def _ensure_code_not_taken(session: Session, code: str) -> None:
    """业务层 code 查重 (表无 UNIQUE 约束, 与 seed 的 SELECT-then-INSERT 同款防线)"""
    existing = session.exec(
        select(RoleAuthority).where(RoleAuthority.code == code)
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"角色 code 已存在: {code}")


def _build_role_row(authority: RoleAuthorityCreate, code: str) -> RoleAuthority:
    """组装入库行: is_system 服务端强制 False, 内置角色只能由 seed 产生"""
    db_authority = RoleAuthority.model_validate(authority)
    db_authority.code = code
    db_authority.is_system = False
    return db_authority


@router.get("", response_model=List[RoleAuthorityResponse], auth_only=True)
def get_role_authorities(session: Session = Depends(get_session)):
    """获取所有角色 (登录即可读, 写操作仍需 SETTINGS.EDIT; 软删角色由前端按 is_active 过滤)"""
    return session.exec(select(RoleAuthority)).all()


@router.post("", response_model=RoleAuthorityResponse)
def create_role_authority(authority: RoleAuthorityCreate, session: Session = Depends(get_session)):
    """创建单个角色 (code 查重, is_system 强制 False)"""
    code = _normalize_role_code(authority.code)
    _ensure_code_not_taken(session, code)
    db_authority = _build_role_row(authority, code)
    session.add(db_authority)
    session.commit()
    session.refresh(db_authority)
    return db_authority


@router.post("/batch", response_model=List[RoleAuthorityResponse])
def create_role_authorities_batch(authorities: List[RoleAuthorityCreate], session: Session = Depends(get_session)):
    """批量创建角色 (逐个查重 + 批内查重, 任一冲突整批失败)"""
    seen_codes: set[str] = set()
    db_authorities: list[RoleAuthority] = []
    for authority in authorities:
        code = _normalize_role_code(authority.code)
        if code in seen_codes:
            raise HTTPException(status_code=409, detail=f"批内角色 code 重复: {code}")
        seen_codes.add(code)
        _ensure_code_not_taken(session, code)
        db_authorities.append(_build_role_row(authority, code))
    session.add_all(db_authorities)
    session.commit()
    for a in db_authorities:
        session.refresh(a)
    return db_authorities


@router.put("/{role_id}", response_model=RoleAuthorityResponse)
def update_role_authority(role_id: str, authority: RoleAuthorityUpdate, session: Session = Depends(get_session)):
    """更新角色基础信息 (SUPER_ADMIN 锁死; code/is_system 已在 schema 层剥离不可达)"""
    db_authority = session.get(RoleAuthority, role_id)
    if not db_authority:
        raise HTTPException(status_code=404, detail="角色未找到")
    if db_authority.code == ROLE_SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="超级管理员角色已锁定, 不可修改")
    # 只更新非 None 的字段
    update_data = authority.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if value is not None:  # 过滤掉 None 值
            setattr(db_authority, key, value)
    session.add(db_authority)
    session.commit()
    session.refresh(db_authority)
    return db_authority


@router.delete("/{role_id}")
def delete_role_authority(role_id: str, session: Session = Depends(get_session)):
    """
    删除角色, 三段式:
      1. 内置角色 → 403
      2. 存在 active 用户绑定 → 409 (先解绑)
      3. 清掉该角色的权限映射后: 有历史绑定 → 软删 is_active=FALSE (审计行 FK 不炸); 无引用 → 硬删
    """
    db_authority = session.get(RoleAuthority, role_id)
    if not db_authority:
        raise HTTPException(status_code=404, detail="角色未找到")
    if db_authority.is_system:
        raise HTTPException(status_code=403, detail="内置角色不可删除")

    assignments = session.exec(
        select(UserRoleAssignment).where(UserRoleAssignment.role_id == role_id)
    ).all()
    active_count = 0
    for assignment in assignments:
        if assignment.is_active:
            active_count += 1
    if active_count > 0:
        raise HTTPException(
            status_code=409,
            detail=f"仍有 {active_count} 个用户绑定该角色, 请先在团队页解绑",
        )

    # 角色的权限映射随角色一起清理 (管理员显式删除操作, 不属于迁移零删除铁律范围)
    bound_permissions = session.exec(
        select(RolePermission).where(RolePermission.role_id == role_id)
    ).all()
    for row in bound_permissions:
        session.delete(row)

    if assignments:
        # 仅剩历史绑定 (is_active=FALSE 的审计行): 硬删会触发 FK 约束, 改软删停用
        db_authority.is_active = False
        session.add(db_authority)
        session.commit()
        return {"message": "角色已停用 (存在历史绑定记录, 保留审计)"}

    session.delete(db_authority)
    session.commit()
    return {"message": "删除成功"}
