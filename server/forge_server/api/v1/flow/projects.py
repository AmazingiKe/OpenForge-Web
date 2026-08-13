from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.constants import PERM_FLOW_FINANCIAL_VIEW
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.flow.models import Project, WorkUnit
from forge_server.modules.flow.schemas import (
    ProjectCreate,
    ProjectFinancialsResponse,
    ProjectResponse,
    ProjectUpdate,
)

# v4 资源声明式: 写自动挂 FLOW.PROJECTS.EDIT;
# 列表读端是全局引用数据 (时间线/状态等页面的坐标系), 降为登录即读,
# FLOW.PROJECTS.VIEW 保留为项目管理页的页面门 (ADR-0006/0013)
router = guarded_router("FLOW.PROJECTS", label="项目")


@router.get("", response_model=List[ProjectResponse], auth_only=True)
def get_projects(session: Session = Depends(get_session)):
    return session.exec(select(Project).order_by(Project.created_at.desc())).all()


@router.get(
    "/financials",
    response_model=List[ProjectFinancialsResponse],
    any_of=[PERM_FLOW_FINANCIAL_VIEW],
)
def get_project_financials(session: Session = Depends(get_session)):
    """财务字段独立读端: 财务横切永远单独把门 (ADR-0013 唯一法定例外)"""
    return session.exec(select(Project)).all()


@router.get("/{project_id}/codes", response_model=List[str], auth_only=True)
def get_project_work_codes(project_id: str, session: Session = Depends(get_session)):
    """项目维度 code list 读端: 取该项目下 work_units 的去重 code

    高效约定: 只 SELECT code 单列 + (project_id, code) 复合索引覆盖过滤/去重/排序,
    过滤 NULL code, 字典序稳定输出 (镜号自然排序由前端做)
    """
    stmt = (
        select(WorkUnit.code)
        .where(WorkUnit.project_id == project_id, WorkUnit.code.is_not(None))
        .distinct()
        .order_by(WorkUnit.code)
    )
    return list(session.exec(stmt).all())


@router.post("", response_model=ProjectResponse)
def create_project(project: ProjectCreate, session: Session = Depends(get_session)):
    db_project = Project.model_validate(project)
    session.add(db_project)
    session.commit()
    session.refresh(db_project)
    return db_project


@router.post("/batch", response_model=List[ProjectResponse])
def create_projects_batch(projects: List[ProjectCreate], session: Session = Depends(get_session)):
    db_projects = [Project.model_validate(project) for project in projects]
    session.add_all(db_projects)
    session.commit()
    for db_project in db_projects:
        session.refresh(db_project)
    return db_projects


@router.put("/{project_id}", response_model=ProjectResponse)
def update_project(project_id: str, project: ProjectUpdate, session: Session = Depends(get_session)):
    db_project = session.get(Project, project_id)
    if not db_project:
        raise HTTPException(status_code=404, detail="项目未找到")

    update_data = project.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if value is not None:
            setattr(db_project, key, value)

    session.add(db_project)
    session.commit()
    session.refresh(db_project)
    return db_project


@router.delete("/{project_id}")
def delete_project(project_id: str, session: Session = Depends(get_session)):
    db_project = session.get(Project, project_id)
    if not db_project:
        raise HTTPException(status_code=404, detail="项目未找到")

    session.delete(db_project)
    session.commit()
    return {"message": "删除成功"}
