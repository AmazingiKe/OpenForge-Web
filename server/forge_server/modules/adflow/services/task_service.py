# Forge AdFlow Module - Task Service
# 任务 CRUD + 批量更新（撤销/重做用）
# 职责：任务排期数据读写
# 场景：tasks router 调用
# 可替换性：迁移到 forge WorkUnit + TimeSpan 双写后下线

import uuid
from typing import List

from fastapi import HTTPException
from sqlmodel import Session, select

from forge_server.modules.adflow.models import AdFlowProject, AdFlowTag, AdFlowTask
from forge_server.modules.adflow.schemas import AdFlowTaskCreate, AdFlowTaskUpdate


def _validate_refs(session: Session, project_id: str, tag_id: str) -> None:
    """校验外键存在（project 与 tag）"""
    if not session.get(AdFlowProject, project_id):
        raise HTTPException(status_code=404, detail="项目未找到")
    if not session.get(AdFlowTag, tag_id):
        raise HTTPException(status_code=404, detail="标签未找到")


def create_task(session: Session, project_id: str, payload: AdFlowTaskCreate) -> AdFlowTask:
    """新增任务条目"""
    _validate_refs(session, project_id, payload.tag_id)
    if payload.start_at > payload.end_at:
        raise HTTPException(status_code=400, detail="start_at 不能晚于 end_at")

    data = payload.model_dump()
    data["id"] = data.get("id") or str(uuid.uuid4())
    data["project_id"] = project_id
    db_task = AdFlowTask(**data)
    session.add(db_task)
    session.commit()
    session.refresh(db_task)
    return db_task


def update_task(session: Session, task_id: str, payload: AdFlowTaskUpdate) -> AdFlowTask:
    """单条更新（拖拽/调整宽度高频调用）"""
    db_task = session.get(AdFlowTask, task_id)
    if not db_task:
        raise HTTPException(status_code=404, detail="任务未找到")

    update_data = payload.model_dump(exclude_unset=True)
    update_data.pop("id", None)  # id 不允许修改

    if "tag_id" in update_data and update_data["tag_id"]:
        if not session.get(AdFlowTag, update_data["tag_id"]):
            raise HTTPException(status_code=404, detail="标签未找到")

    for key, value in update_data.items():
        setattr(db_task, key, value)

    if db_task.start_at > db_task.end_at:
        raise HTTPException(status_code=400, detail="start_at 不能晚于 end_at")

    session.add(db_task)
    session.commit()
    session.refresh(db_task)
    return db_task


def batch_update_tasks(
    session: Session, payloads: List[AdFlowTaskUpdate]
) -> List[AdFlowTask]:
    """批量更新（撤销/重做用，单事务）"""
    updated: List[AdFlowTask] = []
    for payload in payloads:
        if not payload.id:
            raise HTTPException(status_code=400, detail="批量更新必须携带每条 id")
        db_task = session.get(AdFlowTask, payload.id)
        if not db_task:
            raise HTTPException(status_code=404, detail=f"任务 {payload.id} 未找到")

        update_data = payload.model_dump(exclude_unset=True)
        update_data.pop("id", None)
        for key, value in update_data.items():
            setattr(db_task, key, value)
        if db_task.start_at > db_task.end_at:
            raise HTTPException(status_code=400, detail=f"任务 {db_task.id} start_at 晚于 end_at")
        session.add(db_task)
        updated.append(db_task)

    session.commit()
    for t in updated:
        session.refresh(t)
    return updated


def delete_task(session: Session, task_id: str) -> None:
    """删除任务（硬删除）"""
    db_task = session.get(AdFlowTask, task_id)
    if not db_task:
        raise HTTPException(status_code=404, detail="任务未找到")
    session.delete(db_task)
    session.commit()


def list_project_tasks(session: Session, project_id: str) -> List[AdFlowTask]:
    """列出某项目下所有任务（按 row_order）"""
    stmt = (
        select(AdFlowTask)
        .where(AdFlowTask.project_id == project_id)
        .where(AdFlowTask.is_active == True)  # noqa: E712
        .order_by(AdFlowTask.row_order)
    )
    return session.exec(stmt).all()
