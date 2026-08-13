# Forge AdFlow API - Tasks Router
#
# 职责: 任务 CRUD + 批量更新 (撤销/重做)
# 场景: /api/v1/adflow/projects/{project_id}/tasks/* 与 /tasks/*
# 可替换性:
#   - 路由守卫 (v4): guarded_router 自动挂 ADFLOW.{VIEW|EDIT} (GET→VIEW, 写→EDIT)
#   - 行级 ownership: 任务所属项目的 owner_user_id == self 或 SUPER_ADMIN

from typing import List

from fastapi import Depends
from sqlmodel import Session

from forge_server.core.database import get_session
from forge_server.modules.adflow.schemas import (
    AdFlowTaskCreate,
    AdFlowTaskResponse,
    AdFlowTaskUpdate,
)
from forge_server.modules.adflow.services import task_service
from forge_server.modules.adflow.services._ownership import (
    ensure_project_access,
    ensure_task_access,
)
from forge_server.modules.auth.deps import get_current_user
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.organization.models import User

router = guarded_router("ADFLOW", label="广告排期", own_scope=True)


@router.post(
    "/projects/{project_id}/tasks",
    response_model=AdFlowTaskResponse,
)
def create_task(
    project_id: str,
    payload: AdFlowTaskCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """在指定项目下新建任务"""
    ensure_project_access(session, current_user, project_id)
    return task_service.create_task(session, project_id, payload)


@router.get(
    "/projects/{project_id}/tasks", response_model=List[AdFlowTaskResponse]
)
def list_project_tasks(
    project_id: str,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """获取项目下所有任务（按 row_order 升序）"""
    ensure_project_access(session, current_user, project_id)
    return task_service.list_project_tasks(session, project_id)


@router.patch(
    "/tasks/{task_id}",
    response_model=AdFlowTaskResponse,
)
def update_task(
    task_id: str,
    payload: AdFlowTaskUpdate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """单条更新（拖拽/调整宽度高频调用，建议前端 debounce）"""
    ensure_task_access(session, current_user, task_id)
    return task_service.update_task(session, task_id, payload)


@router.post(
    "/tasks/batch-update",
    response_model=List[AdFlowTaskResponse],
)
def batch_update_tasks(
    payloads: List[AdFlowTaskUpdate],
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """批量更新（撤销/重做用，单事务保证原子性）

    行级校验: 对 payload 中每个 task_id 单独校验, 任一不通过即 403,
    避免"半数过/半数 403"的中间态.
    """
    for payload in payloads:
        if payload.id:
            ensure_task_access(session, current_user, payload.id)
    return task_service.batch_update_tasks(session, payloads)


@router.delete(
    "/tasks/{task_id}",
)
def delete_task(
    task_id: str,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """删除任务"""
    ensure_task_access(session, current_user, task_id)
    task_service.delete_task(session, task_id)
    return {"message": "删除成功"}
