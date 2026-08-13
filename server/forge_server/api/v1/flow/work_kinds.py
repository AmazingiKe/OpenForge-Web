# Forge API - Flow Module - Work Kinds Router
# 业务类型 CRUD

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.flow.models import WorkKindCategory
from forge_server.modules.flow.schemas import (
    WorkKindCategoryCreate, WorkKindCategoryUpdate, WorkKindCategoryResponse
)

# v4: 业务类型是全页面共用基础字典, 读端 auth_only 防连锁 403; 写归 SETTINGS.EDIT
router = guarded_router("SETTINGS", label="系统设置")


@router.get("", response_model=List[WorkKindCategoryResponse], auth_only=True)
def get_work_kind_categories(session: Session = Depends(get_session)):
    """获取所有业务类型"""
    return session.exec(select(WorkKindCategory)).all()


@router.post("", response_model=WorkKindCategoryResponse)
def create_work_kind_category(category: WorkKindCategoryCreate, session: Session = Depends(get_session)):
    """创建单个业务类型"""
    db_category = WorkKindCategory.model_validate(category)
    session.add(db_category)
    session.commit()
    session.refresh(db_category)
    return db_category


@router.post("/batch", response_model=List[WorkKindCategoryResponse])
def create_work_kind_categories_batch(categories: List[WorkKindCategoryCreate], session: Session = Depends(get_session)):
    """批量创建业务类型"""
    db_categories = [WorkKindCategory.model_validate(c) for c in categories]
    session.add_all(db_categories)
    session.commit()
    for c in db_categories:
        session.refresh(c)
    return db_categories


@router.put("/{category_id}", response_model=WorkKindCategoryResponse)
def update_work_kind_category(category_id: str, category: WorkKindCategoryUpdate, session: Session = Depends(get_session)):
    """更新业务类型"""
    db_category = session.get(WorkKindCategory, category_id)
    if not db_category:
        raise HTTPException(status_code=404, detail="业务类型未找到")
    # 只更新非 None 的字段
    update_data = category.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if value is not None:  # 过滤掉 None 值
            setattr(db_category, key, value)
    session.add(db_category)
    session.commit()
    session.refresh(db_category)
    return db_category


@router.delete("/{category_id}")
def delete_work_kind_category(category_id: str, session: Session = Depends(get_session)):
    """删除业务类型"""
    db_category = session.get(WorkKindCategory, category_id)
    if not db_category:
        raise HTTPException(status_code=404, detail="业务类型未找到")
    session.delete(db_category)
    session.commit()
    return {"message": "删除成功"}
