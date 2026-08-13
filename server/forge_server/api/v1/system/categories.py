# Forge API - System Module - Categories Router
# 基础字典 CRUD

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.system.models import BasicCategory
from forge_server.modules.system.schemas import (
    BasicCategoryCreate, BasicCategoryUpdate, BasicCategoryResponse
)

# v4: 读端 auth_only (登录即可, 全员消费的基础数据); 写归 SETTINGS.EDIT (guarded_router 自动挂)
router = guarded_router("SETTINGS", label="系统设置")



@router.get("", response_model=List[BasicCategoryResponse], auth_only=True)
def get_basic_categories(domain: str = None, session: Session = Depends(get_session)):
    """获取基础分类列表，可按 domain 筛选"""
    query = select(BasicCategory)
    if domain:
        query = query.where(BasicCategory.domain == domain)
    return session.exec(query).all()


@router.post("", response_model=BasicCategoryResponse)
def create_basic_category(category: BasicCategoryCreate, session: Session = Depends(get_session)):
    """创建单个基础分类"""
    db_category = BasicCategory.model_validate(category)
    session.add(db_category)
    session.commit()
    session.refresh(db_category)
    return db_category


@router.post("/batch", response_model=List[BasicCategoryResponse])
def create_basic_categories_batch(categories: List[BasicCategoryCreate], session: Session = Depends(get_session)):
    """批量创建基础分类"""
    db_categories = [BasicCategory.model_validate(c) for c in categories]
    session.add_all(db_categories)
    session.commit()
    for c in db_categories:
        session.refresh(c)
    return db_categories


@router.put("/{category_id}", response_model=BasicCategoryResponse)
def update_basic_category(category_id: str, category: BasicCategoryUpdate, session: Session = Depends(get_session)):
    """更新基础分类"""
    db_category = session.get(BasicCategory, category_id)
    if not db_category:
        raise HTTPException(status_code=404, detail="分类未找到")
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
def delete_basic_category(category_id: str, session: Session = Depends(get_session)):
    """删除基础分类"""
    db_category = session.get(BasicCategory, category_id)
    if not db_category:
        raise HTTPException(status_code=404, detail="分类未找到")
    session.delete(db_category)
    session.commit()
    return {"message": "删除成功"}
