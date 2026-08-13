# Forge AdFlow API - Markers Router
#
# 职责: 项目日期标记 CRUD + 批量更新 (撤销/重做用)
# 场景: /api/v1/adflow/projects/{project_id}/markers/* 与 /markers/*
# 可替换性:
#   - 路由守卫 (v4): guarded_router 自动挂 ADFLOW.{VIEW|EDIT} (GET→VIEW, 写→EDIT)
#   - 行级 ownership: 标记所属项目的 owner_user_id == self 或 SUPER_ADMIN

from typing import List

from fastapi import Depends
from sqlmodel import Session

from forge_server.core.database import get_session
from forge_server.modules.adflow.schemas import (
    AdFlowMarkerCreate,
    AdFlowMarkerResponse,
    AdFlowMarkerUpdate,
)
from forge_server.modules.adflow.services import marker_service
from forge_server.modules.adflow.services._ownership import (
    ensure_marker_access,
    ensure_project_access,
)
from forge_server.modules.auth.deps import get_current_user
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.organization.models import User

router = guarded_router("ADFLOW", label="广告排期", own_scope=True)


@router.post(
    "/projects/{project_id}/markers",
    response_model=AdFlowMarkerResponse,
)
def create_marker(
    project_id: str,
    payload: AdFlowMarkerCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """在指定项目下新建标记"""
    ensure_project_access(session, current_user, project_id)
    return marker_service.create_marker(session, project_id, payload)


@router.get(
    "/projects/{project_id}/markers", response_model=List[AdFlowMarkerResponse]
)
def list_project_markers(
    project_id: str,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """获取项目下所有标记（按日期+sort 升序）"""
    ensure_project_access(session, current_user, project_id)
    return marker_service.list_project_markers(session, project_id)


@router.patch(
    "/markers/{marker_id}",
    response_model=AdFlowMarkerResponse,
)
def update_marker(
    marker_id: str,
    payload: AdFlowMarkerUpdate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """单条更新"""
    ensure_marker_access(session, current_user, marker_id)
    return marker_service.update_marker(session, marker_id, payload)


@router.post(
    "/markers/batch-update",
    response_model=List[AdFlowMarkerResponse],
)
def batch_update_markers(
    payloads: List[AdFlowMarkerUpdate],
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """批量更新（撤销/重做用，单事务）

    行级校验: 对 payload 中每个 marker_id 单独校验, 任一不通过即 403.
    """
    for payload in payloads:
        if payload.id:
            ensure_marker_access(session, current_user, payload.id)
    return marker_service.batch_update_markers(session, payloads)


@router.delete(
    "/markers/{marker_id}",
)
def delete_marker(
    marker_id: str,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """删除标记（硬删除；UI 端走软删除 PATCH is_active=false）"""
    ensure_marker_access(session, current_user, marker_id)
    marker_service.delete_marker(session, marker_id)
    return {"message": "删除成功"}
