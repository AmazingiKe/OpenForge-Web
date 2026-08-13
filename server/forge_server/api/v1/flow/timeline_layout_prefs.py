# Forge API - Flow Module - Timeline Layout Prefs Router
# 时间线布局偏好 CRUD（团队共享，支持乐观锁）

import uuid
from typing import List, Optional

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from pydantic import BaseModel

from forge_server.core.database import get_session
from forge_server.modules.flow.models import TimelineLayoutPref
from forge_server.modules.auth.guard import guarded_router

# v4 开放模式: 布局偏好属 UI 协作态数据, 全路由 auth_only (登录即可), 不挂权限码
router = guarded_router()


# Schemas
class TimelineLayoutPrefCreate(BaseModel):
    work_unit_id: str
    row_index: Optional[int] = None
    is_pinned: bool = False
    is_hidden: bool = False
    note: Optional[str] = None


class TimelineLayoutPrefUpdate(BaseModel):
    row_index: Optional[int] = None
    is_pinned: Optional[bool] = None
    is_hidden: Optional[bool] = None
    note: Optional[str] = None
    version: int  # 乐观锁版本号


@router.get("", response_model=List[TimelineLayoutPref])
def get_all_layout_prefs(session: Session = Depends(get_session)):
    """获取所有布局偏好（团队共享）"""
    prefs = session.exec(
        select(TimelineLayoutPref).where(TimelineLayoutPref.is_active == True)
    ).all()
    return prefs


@router.get("/{work_unit_id}", response_model=TimelineLayoutPref)
def get_layout_pref(work_unit_id: str, session: Session = Depends(get_session)):
    """获取指定 WorkUnit 的布局偏好"""
    pref = session.exec(
        select(TimelineLayoutPref)
        .where(TimelineLayoutPref.work_unit_id == work_unit_id)
        .where(TimelineLayoutPref.is_active == True)
    ).first()

    if not pref:
        raise HTTPException(status_code=404, detail="布局偏好未找到")

    return pref


@router.post("", response_model=TimelineLayoutPref)
def create_layout_pref(
    pref_data: TimelineLayoutPrefCreate,
    session: Session = Depends(get_session)
):
    """创建布局偏好"""
    # 检查是否已存在
    existing = session.exec(
        select(TimelineLayoutPref)
        .where(TimelineLayoutPref.work_unit_id == pref_data.work_unit_id)
        .where(TimelineLayoutPref.is_active == True)
    ).first()

    if existing:
        raise HTTPException(status_code=409, detail="该 WorkUnit 的布局偏好已存在")

    pref = TimelineLayoutPref(
        id=str(uuid.uuid4()),
        work_unit_id=pref_data.work_unit_id,
        row_index=pref_data.row_index,
        is_pinned=pref_data.is_pinned,
        is_hidden=pref_data.is_hidden,
        note=pref_data.note,
        version=1
    )

    session.add(pref)
    session.commit()
    session.refresh(pref)

    return pref


@router.put("/{id}", response_model=TimelineLayoutPref)
def update_layout_pref(
    id: str,
    pref_data: TimelineLayoutPrefUpdate,
    session: Session = Depends(get_session)
):
    """更新布局偏好（带乐观锁检查）"""
    pref = session.get(TimelineLayoutPref, id)

    if not pref or not pref.is_active:
        raise HTTPException(status_code=404, detail="布局偏好未找到")

    # 乐观锁版本检查
    if pref.version != pref_data.version:
        raise HTTPException(
            status_code=409,
            detail="版本冲突，其他用户已修改此偏好，请刷新后重试"
        )

    # 更新字段
    if pref_data.row_index is not None:
        pref.row_index = pref_data.row_index
    if pref_data.is_pinned is not None:
        pref.is_pinned = pref_data.is_pinned
    if pref_data.is_hidden is not None:
        pref.is_hidden = pref_data.is_hidden
    if pref_data.note is not None:
        pref.note = pref_data.note

    # 版本号递增
    pref.version += 1

    session.add(pref)
    session.commit()
    session.refresh(pref)

    return pref


@router.delete("/{id}")
def delete_layout_pref(id: str, session: Session = Depends(get_session)):
    """删除布局偏好（软删除）"""
    pref = session.get(TimelineLayoutPref, id)

    if not pref or not pref.is_active:
        raise HTTPException(status_code=404, detail="布局偏好未找到")

    pref.is_active = False
    session.add(pref)
    session.commit()

    return {"message": "布局偏好已删除"}
