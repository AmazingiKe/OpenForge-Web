# Forge API - System Module - Career Levels Router
# 职级管理 CRUD

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.system.models import CareerLevelCategory
from forge_server.modules.system.schemas import (
    CareerLevelCategoryCreate, CareerLevelCategoryUpdate, CareerLevelCategoryResponse
)

# v4: 读端 auth_only (登录即可, 全员消费的基础数据); 写归 SETTINGS.EDIT (guarded_router 自动挂)
router = guarded_router("SETTINGS", label="系统设置")



@router.get("", response_model=List[CareerLevelCategoryResponse], auth_only=True)
def get_career_levels(session: Session = Depends(get_session)):
    """获取所有职级"""
    return session.exec(select(CareerLevelCategory)).all()


@router.post("", response_model=CareerLevelCategoryResponse)
def create_career_level(level: CareerLevelCategoryCreate, session: Session = Depends(get_session)):
    """创建单个职级"""
    db_level = CareerLevelCategory.model_validate(level)
    session.add(db_level)
    session.commit()
    session.refresh(db_level)
    return db_level


@router.post("/batch", response_model=List[CareerLevelCategoryResponse])
def create_career_levels_batch(levels: List[CareerLevelCategoryCreate], session: Session = Depends(get_session)):
    """批量创建职级"""
    db_levels = [CareerLevelCategory.model_validate(l) for l in levels]
    session.add_all(db_levels)
    session.commit()
    for l in db_levels:
        session.refresh(l)
    return db_levels


@router.put("/{level_id}", response_model=CareerLevelCategoryResponse)
def update_career_level(level_id: str, level: CareerLevelCategoryUpdate, session: Session = Depends(get_session)):
    """更新职级"""
    db_level = session.get(CareerLevelCategory, level_id)
    if not db_level:
        raise HTTPException(status_code=404, detail="职级未找到")
    # 只更新非 None 的字段
    update_data = level.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if value is not None:  # 过滤掉 None 值
            setattr(db_level, key, value)
    session.add(db_level)
    session.commit()
    session.refresh(db_level)
    return db_level


@router.delete("/{level_id}")
def delete_career_level(level_id: str, session: Session = Depends(get_session)):
    """删除职级"""
    db_level = session.get(CareerLevelCategory, level_id)
    if not db_level:
        raise HTTPException(status_code=404, detail="职级未找到")
    session.delete(db_level)
    session.commit()
    return {"message": "删除成功"}
