from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.flow.models import ProjectTypeCategory
from forge_server.modules.flow.schemas import (
    ProjectTypeCategoryCreate,
    ProjectTypeCategoryResponse,
    ProjectTypeCategoryUpdate,
)

# v4: 项目类型是全页面共用基础字典, 读端 auth_only 防连锁 403; 写归 SETTINGS.EDIT
router = guarded_router("SETTINGS", label="系统设置")


@router.get("", response_model=List[ProjectTypeCategoryResponse], auth_only=True)
def get_project_type_categories(session: Session = Depends(get_session)):
    return session.exec(
        select(ProjectTypeCategory).order_by(ProjectTypeCategory.sort.asc(), ProjectTypeCategory.created_at.asc())
    ).all()


@router.post("", response_model=ProjectTypeCategoryResponse)
def create_project_type_category(
    category: ProjectTypeCategoryCreate, session: Session = Depends(get_session)
):
    db_category = ProjectTypeCategory.model_validate(category)
    session.add(db_category)
    session.commit()
    session.refresh(db_category)
    return db_category


@router.put("/{category_id}", response_model=ProjectTypeCategoryResponse)
def update_project_type_category(
    category_id: str, category: ProjectTypeCategoryUpdate, session: Session = Depends(get_session)
):
    db_category = session.get(ProjectTypeCategory, category_id)
    if not db_category:
        raise HTTPException(status_code=404, detail="项目类型未找到")

    update_data = category.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if value is not None:
            setattr(db_category, key, value)

    session.add(db_category)
    session.commit()
    session.refresh(db_category)
    return db_category


@router.delete("/{category_id}")
def delete_project_type_category(category_id: str, session: Session = Depends(get_session)):
    db_category = session.get(ProjectTypeCategory, category_id)
    if not db_category:
        raise HTTPException(status_code=404, detail="项目类型未找到")

    session.delete(db_category)
    session.commit()
    return {"message": "删除成功"}
