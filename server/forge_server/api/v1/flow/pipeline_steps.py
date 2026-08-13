# Forge API - Flow Module - Pipeline Steps Router
# 制作环节 CRUD

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.flow.models import PipelineStep
from forge_server.modules.flow.schemas import (
    PipelineStepCreate, PipelineStepUpdate, PipelineStepResponse
)

# v4: 制作环节是基础系统配置, 写归 SETTINGS.EDIT
# TODO(auth): GET 保持 public 以维持 C4D ForgeAPI.get_pipeline_steps 无 session 调用,
# 待 FORGE_API_KEYS 服务级鉴权落地后改 auth_only
router = guarded_router("SETTINGS", label="系统设置")


def _build_materialized_path(session: Session, parent_id: str | None, self_id: str) -> str:
    """构建 materialized_path（全程用 id 拼接，code 改名不影响 path）

    格式约定：
        根节点    /<self_id>
        子节点    <parent.materialized_path>/<self_id>
    """
    if not parent_id:
        return f"/{self_id}"

    parent = session.get(PipelineStep, parent_id)
    if not parent:
        raise HTTPException(status_code=400, detail=f"父级环节 {parent_id} 不存在")

    return f"{parent.materialized_path}/{self_id}"


def _update_descendants_path(session: Session, parent_id: str, new_parent_path: str):
    """当节点路径变更时，级联更新所有子孙节点的 materialized_path（用 id 重拼）"""
    children = session.exec(
        select(PipelineStep).where(PipelineStep.parent_id == parent_id)
    ).all()

    for child in children:
        child.materialized_path = f"{new_parent_path}/{child.id}"
        session.add(child)
        # 递归更新孙节点（用刚算出的子节点新路径作为下一层的父路径）
        _update_descendants_path(session, child.id, child.materialized_path)


@router.get("", response_model=List[PipelineStepResponse], public=True)
def get_pipeline_steps(session: Session = Depends(get_session)):
    """获取所有制作环节"""
    return session.exec(select(PipelineStep)).all()


@router.post("", response_model=PipelineStepResponse)
def create_pipeline_step(step: PipelineStepCreate, session: Session = Depends(get_session)):
    """创建单个制作环节（materialized_path 由后端自动计算）"""
    # 先算好物化路径，再构造 ORM 实体，避免 nullable=False 校验中间态
    payload = step.model_dump(exclude={"materialized_path"})
    payload["materialized_path"] = _build_materialized_path(session, step.parent_id, step.id)
    db_step = PipelineStep(**payload)
    session.add(db_step)
    session.commit()
    session.refresh(db_step)
    return db_step


@router.put("/{step_id}", response_model=PipelineStepResponse)
def update_pipeline_step(step_id: str, step: PipelineStepUpdate, session: Session = Depends(get_session)):
    """更新制作环节（仅 parent_id 变更时自动重算路径树；code/name 改名不影响 path）"""
    db_step = session.get(PipelineStep, step_id)
    if not db_step:
        raise HTTPException(status_code=404, detail="制作环节未找到")

    update_data = step.model_dump(exclude_unset=True)
    parent_changed = "parent_id" in update_data and update_data["parent_id"] != db_step.parent_id

    for key, value in update_data.items():
        setattr(db_step, key, value)

    # 仅父级变更 → 重算自身及子孙路径（path 全程用 id，code 改名无需重算）
    if parent_changed:
        new_path = _build_materialized_path(session, db_step.parent_id, db_step.id)
        db_step.materialized_path = new_path
        _update_descendants_path(session, db_step.id, new_path)

    session.add(db_step)
    session.commit()
    session.refresh(db_step)
    return db_step


@router.delete("/{step_id}")
def delete_pipeline_step(step_id: str, session: Session = Depends(get_session)):
    """删除制作环节"""
    db_step = session.get(PipelineStep, step_id)
    if not db_step:
        raise HTTPException(status_code=404, detail="制作环节未找到")
    session.delete(db_step)
    session.commit()
    return {"message": "删除成功"}
