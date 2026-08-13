# Forge API - Organization Module - Users Router
# 用户管理 CRUD

import uuid

from fastapi import Depends, HTTPException
from sqlalchemy import text
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.core.auth_utils import hash_password
from forge_server.modules.auth.constants import PERM_FLOW_TEAM_EDIT
from forge_server.modules.auth.deps import get_current_user
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.organization.models import User
from forge_server.modules.organization.schemas import (
    SetUserRolePayload,
    UserCreate,
    UserResponse,
    UserUpdate,
)
from forge_server.modules.system.models import UserRoleAssignment

# v4: 账号管理写操作归 SETTINGS.EDIT; 用户列表是指派下拉等协作基础数据, 读端 auth_only;
# 业务态角色调整 (团队页入口) 单独走 FLOW.TEAM.EDIT
router = guarded_router("SETTINGS", label="系统设置")


def _build_user_response(user: User, role_id_by_user: dict[str, str]) -> UserResponse:
    """把 User ORM 转 UserResponse, 注入 role_id (按 user_role_assignments 取 active 第一条)"""
    data = user.model_dump()
    data["role_id"] = role_id_by_user.get(user.id)
    return UserResponse(**data)


@router.get("", response_model=List[UserResponse], auth_only=True)
def get_users(session: Session = Depends(get_session)):
    """
    获取所有团队成员 (含 role_id 聚合)

    过滤语义: 排除 is_pending_approval=TRUE 的候选人,
    他们走独立的 /auth/pending-users 入口和审批 tab, 不该混进团队列表
    (否则归档视图和审批 tab 会双重显示同一个人).
    """
    users = session.exec(
        select(User).where(User.is_pending_approval == False)
    ).all()
    # 一次性把全量 user→role 关系拉出来, 避免 N+1
    rows = session.exec(
        text(
            "SELECT DISTINCT ON (user_id) user_id, role_id "
            "FROM user_role_assignments "
            "WHERE is_active = TRUE AND scope_type = 'GLOBAL' "
            "ORDER BY user_id, granted_at DESC NULLS LAST"
        )
    ).all()
    role_id_by_user = {r[0]: r[1] for r in rows}
    return [_build_user_response(u, role_id_by_user) for u in users]


@router.put(
    "/{user_id}/role",
    any_of=[PERM_FLOW_TEAM_EDIT],
)
def set_user_role(
    user_id: str,
    payload: SetUserRolePayload,
    operator: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """
    全量替换某用户角色 (单角色语义):
      - 先把该用户所有 active GLOBAL 角色置 is_active=false (保留历史)
      - 若 payload.role_id 不为 null, 再插一条新 active 绑定
      - 不删除既有 user_role_assignments 行 (审计追溯)
    """
    db_user = session.get(User, user_id)
    if not db_user:
        raise HTTPException(status_code=404, detail="用户未找到")

    session.exec(
        text(
            "UPDATE user_role_assignments SET is_active = FALSE "
            "WHERE user_id = :u AND scope_type = 'GLOBAL' AND is_active = TRUE"
        ),
        params={"u": user_id},
    )
    if payload.role_id:
        session.add(
            UserRoleAssignment(
                id=str(uuid.uuid4()),
                user_id=user_id,
                role_id=payload.role_id,
                scope_type="GLOBAL",
                granted_by=operator.id,
                is_active=True,
            )
        )
    session.commit()
    return {"ok": True, "role_id": payload.role_id}


@router.post(
    "",
    response_model=UserResponse,)
def create_user(user: UserCreate, session: Session = Depends(get_session)):
    """创建单个用户"""
    # 排除 password，单独处理
    user_data = user.model_dump(exclude={"password"})
    db_user = User(**user_data)
    if user.password:
        db_user.password_hash = hash_password(user.password)
    session.add(db_user)
    session.commit()
    session.refresh(db_user)
    return db_user


@router.post(
    "/batch",
    response_model=List[UserResponse],)
def create_users_batch(users: List[UserCreate], session: Session = Depends(get_session)):
    """批量创建用户"""
    db_users = []
    for u in users:
        u_data = u.model_dump(exclude={"password"})
        db_user = User(**u_data)
        if u.password:
            db_user.password_hash = hash_password(u.password)
        db_users.append(db_user)
    session.add_all(db_users)
    session.commit()
    for u in db_users:
        session.refresh(u)
    return db_users


@router.put(
    "/{user_id}",
    response_model=UserResponse,)
def update_user(user_id: str, user: UserUpdate, session: Session = Depends(get_session)):
    """
    更新用户

    特殊语义 (v3 修复):
      "恢复"未审批用户 = 重新打回审批队列, 而不是直接放行登录.
      触发条件: 客户端把 is_active 从 false 改 true, 且该用户 department_id 为空
      (= 历史上从未通过审批, 例如刚才被"拒绝"的注册账号).
      实际写入: is_active=false, is_pending_approval=true → 重新出现在 ApprovalPanel.
    """
    db_user = session.get(User, user_id)
    if not db_user:
        raise HTTPException(status_code=404, detail="用户未找到")
    # 排除 password，单独哈希处理
    update_data = user.model_dump(exclude_unset=True, exclude={"password"})

    # "恢复未审批账号" 截断: 客户端试图把 inactive + 没部门的人激活 → 改为打回 pending
    reroute_to_pending = (
        update_data.get("is_active") is True
        and not db_user.is_active
        and not db_user.department_id
    )
    if reroute_to_pending:
        update_data["is_active"] = False
        db_user.is_pending_approval = True

    for key, value in update_data.items():
        if value is not None:
            setattr(db_user, key, value)
    if user.password is not None:
        db_user.password_hash = hash_password(user.password)
    session.add(db_user)
    session.commit()
    session.refresh(db_user)
    return db_user


@router.delete(
    "/{user_id}",)
def delete_user(user_id: str, session: Session = Depends(get_session)):
    """删除用户"""
    db_user = session.get(User, user_id)
    if not db_user:
        raise HTTPException(status_code=404, detail="用户未找到")
    session.delete(db_user)
    session.commit()
    return {"message": "删除成功"}


@router.get("/{user_id}/wecom-link", auth_only=True)
def get_user_wecom_link(user_id: str, session: Session = Depends(get_session)):
    """查询用户关联的企业微信 userid"""
    from sqlalchemy import text

    statement = select(text("wecom_user_id")).select_from(
        text("wecom_user_links")
    ).where(text("user_id = :user_id AND is_active = true"))
    result = session.exec(statement, params={"user_id": user_id}).first()

    if not result:
        return {"user_id": user_id, "wecom_userid": None}
    return {"user_id": user_id, "wecom_userid": result}
