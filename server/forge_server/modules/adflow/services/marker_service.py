# Forge AdFlow Module - Marker Service
# 项目日期标记 CRUD（里程碑 / 会议 / 截止 / 自定义）
# 职责：与 task 正交的事件维度数据读写
# 场景：markers router 调用
# 可替换性：迁移到 forge milestones 后整体下线

import uuid
from typing import List

from fastapi import HTTPException
from sqlmodel import Session, select

from forge_server.modules.adflow.models import AdFlowMarker, AdFlowProject
from forge_server.modules.adflow.schemas import AdFlowMarkerCreate, AdFlowMarkerUpdate


def _validate_project(session: Session, project_id: str) -> None:
    if not session.get(AdFlowProject, project_id):
        raise HTTPException(status_code=404, detail="项目未找到")


def create_marker(
    session: Session, project_id: str, payload: AdFlowMarkerCreate
) -> AdFlowMarker:
    _validate_project(session, project_id)
    data = payload.model_dump()
    data["id"] = data.get("id") or str(uuid.uuid4())
    data["project_id"] = project_id
    db_marker = AdFlowMarker(**data)
    session.add(db_marker)
    session.commit()
    session.refresh(db_marker)
    return db_marker


def update_marker(
    session: Session, marker_id: str, payload: AdFlowMarkerUpdate
) -> AdFlowMarker:
    db_marker = session.get(AdFlowMarker, marker_id)
    if not db_marker:
        raise HTTPException(status_code=404, detail="标记未找到")

    update_data = payload.model_dump(exclude_unset=True)
    update_data.pop("id", None)

    for key, value in update_data.items():
        setattr(db_marker, key, value)

    session.add(db_marker)
    session.commit()
    session.refresh(db_marker)
    return db_marker


def batch_update_markers(
    session: Session, payloads: List[AdFlowMarkerUpdate]
) -> List[AdFlowMarker]:
    """批量更新（撤销/重做用，单事务）"""
    updated: List[AdFlowMarker] = []
    for payload in payloads:
        if not payload.id:
            raise HTTPException(status_code=400, detail="批量更新必须携带每条 id")
        db_marker = session.get(AdFlowMarker, payload.id)
        if not db_marker:
            raise HTTPException(status_code=404, detail=f"标记 {payload.id} 未找到")

        update_data = payload.model_dump(exclude_unset=True)
        update_data.pop("id", None)
        for key, value in update_data.items():
            setattr(db_marker, key, value)
        session.add(db_marker)
        updated.append(db_marker)

    session.commit()
    for m in updated:
        session.refresh(m)
    return updated


def delete_marker(session: Session, marker_id: str) -> None:
    db_marker = session.get(AdFlowMarker, marker_id)
    if not db_marker:
        raise HTTPException(status_code=404, detail="标记未找到")
    session.delete(db_marker)
    session.commit()


def list_project_markers(session: Session, project_id: str) -> List[AdFlowMarker]:
    """列出某项目下所有 active 标记（按日期+sort 升序）"""
    stmt = (
        select(AdFlowMarker)
        .where(AdFlowMarker.project_id == project_id)
        .where(AdFlowMarker.is_active == True)  # noqa: E712
        .order_by(AdFlowMarker.marker_date, AdFlowMarker.sort)
    )
    return session.exec(stmt).all()
