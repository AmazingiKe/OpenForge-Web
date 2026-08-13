# Forge AdFlow Module - Project Service
# 项目 CRUD + 详情聚合
# 职责：项目主表读写 + 关联 tasks 拉取
# 场景：projects router 调用
# 可替换性：迁移到 forge Project service 后下线

import uuid
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy import delete as sa_delete
from sqlmodel import Session, select

from forge_core.logger import logger
from forge_server.modules.adflow.models import AdFlowMarker, AdFlowProject, AdFlowTask
from forge_server.modules.adflow.schemas import AdFlowProjectCreate, AdFlowProjectUpdate


def list_projects(
    session: Session,
    owner_user_id: Optional[str] = None,
    include_archived: bool = False,
) -> List[AdFlowProject]:
    """列出项目
    - owner_user_id: 仅返回该用户的项目（None = 不过滤）
    - include_archived: True 时同时返回已归档(is_active=False)项目，供 UI 分区展示
    """
    stmt = select(AdFlowProject)
    if not include_archived:
        stmt = stmt.where(AdFlowProject.is_active == True)  # noqa: E712
    if owner_user_id:
        stmt = stmt.where(AdFlowProject.owner_user_id == owner_user_id)
    stmt = stmt.order_by(AdFlowProject.created_at.desc())
    return session.exec(stmt).all()


def get_project(session: Session, project_id: str) -> AdFlowProject:
    """按 ID 获取项目（不含 tasks）"""
    db_project = session.get(AdFlowProject, project_id)
    if not db_project:
        raise HTTPException(status_code=404, detail="项目未找到")
    return db_project


def get_project_with_tasks(session: Session, project_id: str) -> dict:
    """获取项目详情（含 tasks + markers 列表）"""
    db_project = get_project(session, project_id)
    tasks_stmt = (
        select(AdFlowTask)
        .where(AdFlowTask.project_id == project_id)
        .where(AdFlowTask.is_active == True)  # noqa: E712
        .order_by(AdFlowTask.row_order)
    )
    tasks = session.exec(tasks_stmt).all()
    markers_stmt = (
        select(AdFlowMarker)
        .where(AdFlowMarker.project_id == project_id)
        .where(AdFlowMarker.is_active == True)  # noqa: E712
        .order_by(AdFlowMarker.marker_date, AdFlowMarker.sort)
    )
    markers = session.exec(markers_stmt).all()
    return {
        **db_project.model_dump(),
        "tasks": [t.model_dump() for t in tasks],
        "markers": [m.model_dump() for m in markers],
    }


def create_project(
    session: Session,
    payload: AdFlowProjectCreate,
    fallback_owner_user_id: Optional[str] = None,
) -> AdFlowProject:
    """创建项目；payload 未指定 owner_user_id 时回退用 fallback（当前登录用户）"""
    data = payload.model_dump()
    data["id"] = data.get("id") or str(uuid.uuid4())
    if not data.get("owner_user_id"):
        data["owner_user_id"] = fallback_owner_user_id
    db_project = AdFlowProject(**data)
    session.add(db_project)
    session.commit()
    session.refresh(db_project)
    return db_project


def update_project(
    session: Session, project_id: str, payload: AdFlowProjectUpdate
) -> AdFlowProject:
    """更新项目（部分字段）"""
    db_project = get_project(session, project_id)
    update_data = payload.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_project, key, value)
    session.add(db_project)
    session.commit()
    session.refresh(db_project)
    return db_project


def delete_project(session: Session, project_id: str) -> None:
    """级联删除项目及其所有任务（硬删除）

    用 SQL 直发 DELETE + 显式 flush 控制顺序：
    AdFlowTask ↔ AdFlowProject 间未声明 SQLAlchemy relationship()，
    若依赖 ORM session 推断 flush 顺序，可能把项目 DELETE 排在子任务 DELETE 之前，
    触发 PostgreSQL FK 约束 → IntegrityError → 500。
    """
    db_project = get_project(session, project_id)
    try:
        # 1. 子表批量物理删除（绕开 ORM session 排序）
        session.exec(
            sa_delete(AdFlowTask).where(AdFlowTask.project_id == project_id)
        )
        session.exec(
            sa_delete(AdFlowMarker).where(AdFlowMarker.project_id == project_id)
        )
        session.flush()  # 强制子表 DELETE 先落库

        # 2. 主表删除
        session.delete(db_project)
        session.commit()
    except Exception:
        session.rollback()
        # logger.exception 会把完整 traceback 写入 forge.log，便于复现时定位
        logger.exception("AdFlow 项目删除失败 project_id=%s", project_id)
        raise HTTPException(status_code=500, detail="项目删除失败，详见服务端日志")
