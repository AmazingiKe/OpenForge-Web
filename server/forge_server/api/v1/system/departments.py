# Forge API - System Module - Departments Router
# 部门管理 CRUD

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.system.models import DepartmentCategory
from forge_server.modules.system.schemas import (
    DepartmentCategoryCreate, DepartmentCategoryUpdate, DepartmentCategoryResponse
)

# v4: 读端 auth_only (登录即可, 全员消费的基础数据); 写归 SETTINGS.EDIT (guarded_router 自动挂)
router = guarded_router("SETTINGS", label="系统设置")



@router.get("", response_model=List[DepartmentCategoryResponse], auth_only=True)
def get_departments(session: Session = Depends(get_session)):
    """获取所有部门"""
    return session.exec(select(DepartmentCategory)).all()


@router.post("", response_model=DepartmentCategoryResponse)
def create_department(department: DepartmentCategoryCreate, session: Session = Depends(get_session)):
    """创建单个部门"""
    db_department = DepartmentCategory.model_validate(department)
    session.add(db_department)
    session.commit()
    session.refresh(db_department)
    return db_department


@router.post("/batch", response_model=List[DepartmentCategoryResponse])
def create_departments_batch(departments: List[DepartmentCategoryCreate], session: Session = Depends(get_session)):
    """批量创建部门"""
    db_departments = [DepartmentCategory.model_validate(d) for d in departments]
    session.add_all(db_departments)
    session.commit()
    for d in db_departments:
        session.refresh(d)
    return db_departments


@router.put("/{department_id}", response_model=DepartmentCategoryResponse)
def update_department(department_id: str, department: DepartmentCategoryUpdate, session: Session = Depends(get_session)):
    """更新部门"""
    db_department = session.get(DepartmentCategory, department_id)
    if not db_department:
        raise HTTPException(status_code=404, detail="部门未找到")
    # 只更新非 None 的字段
    update_data = department.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if value is not None:  # 过滤掉 None 值
            setattr(db_department, key, value)
    session.add(db_department)
    session.commit()
    session.refresh(db_department)
    return db_department


@router.delete("/{department_id}")
def delete_department(department_id: str, session: Session = Depends(get_session)):
    """删除部门"""
    db_department = session.get(DepartmentCategory, department_id)
    if not db_department:
        raise HTTPException(status_code=404, detail="部门未找到")
    session.delete(db_department)
    session.commit()
    return {"message": "删除成功"}
