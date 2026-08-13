# Forge API - Flow Module - Pipeline Templates Router
# 制作环节预设 CRUD（全局共享）

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.flow.models import PipelineTemplate
from forge_server.modules.flow.schemas import (
    PipelineTemplateCreate, PipelineTemplateUpdate, PipelineTemplateResponse
)

# 预设是基础系统配置, 写归 SETTINGS.EDIT; GET 保持 public 与 pipeline_steps 对齐
router = guarded_router("SETTINGS", label="系统设置")


@router.get("", response_model=List[PipelineTemplateResponse], public=True)
def get_pipeline_templates(session: Session = Depends(get_session)):
    """获取所有制作环节预设（按 sort 升序）"""
    return session.exec(select(PipelineTemplate).order_by(PipelineTemplate.sort)).all()


@router.post("", response_model=PipelineTemplateResponse)
def create_pipeline_template(template: PipelineTemplateCreate, session: Session = Depends(get_session)):
    """创建预设"""
    db_template = PipelineTemplate(**template.model_dump())
    session.add(db_template)
    session.commit()
    session.refresh(db_template)
    return db_template


@router.put("/{template_id}", response_model=PipelineTemplateResponse)
def update_pipeline_template(template_id: str, template: PipelineTemplateUpdate, session: Session = Depends(get_session)):
    """更新预设（字段级 patch）"""
    db_template = session.get(PipelineTemplate, template_id)
    if not db_template:
        raise HTTPException(status_code=404, detail="制作环节预设未找到")

    update_data = template.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_template, key, value)

    session.add(db_template)
    session.commit()
    session.refresh(db_template)
    return db_template


@router.delete("/{template_id}")
def delete_pipeline_template(template_id: str, session: Session = Depends(get_session)):
    """删除预设"""
    db_template = session.get(PipelineTemplate, template_id)
    if not db_template:
        raise HTTPException(status_code=404, detail="制作环节预设未找到")
    session.delete(db_template)
    session.commit()
    return {"message": "删除成功"}
