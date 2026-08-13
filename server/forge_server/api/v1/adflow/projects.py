# Forge AdFlow API - Projects Router
#
# 职责: AdFlow 项目 CRUD (含详情聚合 tasks / markers)
# 场景: /api/v1/adflow/projects/*
# 可替换性 (v4):
#   - 路由守卫: guarded_router 自动挂 ADFLOW.{VIEW|EDIT}, own_scope=True 支持 OWN 行级档
#   - 行级 ownership: 统一走 authz.can / _ownership.ensure_project_access
#   - 列表"看全部 vs 只看自己" 由 EDIT 的 scope 驱动 (ALL=全部 / OWN 或无=自己的)

from typing import List

from fastapi import Depends
from sqlmodel import Session

from forge_server.core.database import get_session
from forge_server.modules.adflow.schemas import (
    AdFlowProjectCreate,
    AdFlowProjectDetailResponse,
    AdFlowProjectResponse,
    AdFlowProjectUpdate,
)
from forge_server.modules.adflow.services import project_service
from forge_server.modules.adflow.services._ownership import ensure_project_access
from forge_server.modules.auth.authz import can, ensure_can
from forge_server.modules.auth.constants import PERM_ADFLOW_EDIT
from forge_server.modules.auth.deps import get_current_user
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.organization.models import User

router = guarded_router("ADFLOW", label="广告排期", own_scope=True)


@router.get("", response_model=List[AdFlowProjectResponse])
def list_projects(
    include_archived: bool = False,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """获取项目列表
    - 持 ADFLOW.EDIT scope=ALL: 看全部项目
    - 其余 (scope=OWN / 仅 VIEW): 只看 owner_user_id == self 的项目
    - include_archived=true: 同时返回归档(is_active=False)项目, UI 在前端分区展示
    """
    # can() 不带 owner_id: scope=ALL → True, scope=OWN → False (保守语义恰好表达"看全部")
    can_see_all = can(session, current_user, PERM_ADFLOW_EDIT)
    if can_see_all:
        owner_filter = None
    else:
        owner_filter = current_user.id
    return project_service.list_projects(
        session,
        owner_user_id=owner_filter,
        include_archived=include_archived,
    )


@router.post("", response_model=AdFlowProjectResponse)
def create_project(
    payload: AdFlowProjectCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """创建项目（owner_user_id 缺省取当前登录用户）

    行级校验: scope=OWN 时只能给自己建, 替他人建项目需要 scope=ALL
    """
    target_owner_id = payload.owner_user_id
    if not target_owner_id:
        target_owner_id = current_user.id
    ensure_can(
        session, current_user, PERM_ADFLOW_EDIT,
        owner_id=target_owner_id, detail="无权替他人创建项目",
    )
    return project_service.create_project(
        session, payload, fallback_owner_user_id=current_user.id
    )


@router.get("/{project_id}", response_model=AdFlowProjectDetailResponse)
def get_project_detail(
    project_id: str,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """获取项目详情（含 tasks + markers 列表）

    行级校验: owner 自己 (EDIT scope=OWN) 或 EDIT scope=ALL 可读; 其它 403
    """
    ensure_project_access(session, current_user, project_id)
    return project_service.get_project_with_tasks(session, project_id)


@router.patch("/{project_id}", response_model=AdFlowProjectResponse)
def update_project(
    project_id: str,
    payload: AdFlowProjectUpdate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """更新项目"""
    ensure_project_access(session, current_user, project_id)
    return project_service.update_project(session, project_id, payload)


@router.delete("/{project_id}")
def delete_project(
    project_id: str,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """删除项目（级联删除其下所有任务）"""
    ensure_project_access(session, current_user, project_id)
    project_service.delete_project(session, project_id)
    return {"message": "删除成功"}
