# Forge API - Asset Module - Tags Router
# 资产语义标签 CRUD（组 → 标签 两级）
# 读：登录即可（网格左侧栏全员要用）；写：对齐 pipeline_steps 归 SETTINGS.EDIT

import uuid
from typing import List

from fastapi import Depends, HTTPException
from sqlmodel import Session, select

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.asset.models import AssetTag, AssetTagLink
from forge_server.modules.asset.schemas import (
    AssetTagCreate,
    AssetTagResponse,
    AssetTagUpdate,
)

router = guarded_router("SETTINGS", label="系统设置")


def _validate_parent(session: Session, parent_id: str) -> AssetTag:
    """两级硬约束：父节点必须存在、是分组、且自身没有父级"""
    parent = session.get(AssetTag, parent_id)
    if not parent:
        raise HTTPException(status_code=400, detail=f"父级标签组 {parent_id} 不存在")
    if not parent.is_group:
        raise HTTPException(status_code=400, detail=f"{parent.name} 不是分组节点，不能挂子标签")
    if parent.parent_id:
        raise HTTPException(status_code=400, detail="标签层级固定为 组 → 标签 两级，不允许更深")
    return parent


def _validate_name_unique(session: Session, parent_id: str | None, name: str, exclude_id: str | None = None) -> None:
    """同一父级下 name 唯一（跨组允许重名）"""
    stmt = select(AssetTag).where(
        AssetTag.parent_id == parent_id,
        AssetTag.name == name,
    )
    existing = session.exec(stmt).first()
    if existing and existing.id != exclude_id:
        raise HTTPException(status_code=409, detail=f"同级下已存在同名标签「{name}」")


@router.get("", response_model=List[AssetTagResponse], auth_only=True)
def get_asset_tags(session: Session = Depends(get_session)):
    """全量标签（组 + 标签），前端按 parent_id 组装两级结构"""
    return session.exec(select(AssetTag).order_by(AssetTag.sort)).all()  # type: ignore[arg-type]


@router.post("", response_model=AssetTagResponse)
def create_asset_tag(payload: AssetTagCreate, session: Session = Depends(get_session)):
    """创建标签组（is_group=True，parent 必空）或标签（parent 必为组）"""
    if payload.is_group:
        if payload.parent_id:
            raise HTTPException(status_code=400, detail="分组节点不能有父级")
    else:
        if not payload.parent_id:
            raise HTTPException(status_code=400, detail="标签必须挂在一个标签组下")
        _validate_parent(session, payload.parent_id)

    _validate_name_unique(session, payload.parent_id, payload.name)

    tag = AssetTag(
        id=str(uuid.uuid4()),
        parent_id=payload.parent_id,
        name=payload.name,
        name_en=payload.name_en,
        is_group=payload.is_group,
        color=payload.color,
        icon=payload.icon,
        sort=payload.sort,
    )
    session.add(tag)
    session.commit()
    session.refresh(tag)
    return tag


@router.put("/{tag_id}", response_model=AssetTagResponse)
def update_asset_tag(tag_id: str, payload: AssetTagUpdate, session: Session = Depends(get_session)):
    tag = session.get(AssetTag, tag_id)
    if not tag:
        raise HTTPException(status_code=404, detail="标签未找到")

    update_data = payload.model_dump(exclude_unset=True)

    if "parent_id" in update_data:
        new_parent_id = update_data["parent_id"]
        if tag.is_group:
            if new_parent_id:
                raise HTTPException(status_code=400, detail="分组节点不能有父级")
        else:
            if not new_parent_id:
                raise HTTPException(status_code=400, detail="标签必须挂在一个标签组下")
            _validate_parent(session, new_parent_id)

    if "name" in update_data:
        target_parent = update_data.get("parent_id", tag.parent_id)
        _validate_name_unique(session, target_parent, update_data["name"], exclude_id=tag.id)

    for key, value in update_data.items():
        setattr(tag, key, value)

    session.add(tag)
    session.commit()
    session.refresh(tag)
    return tag


@router.delete("/{tag_id}")
def delete_asset_tag(tag_id: str, session: Session = Depends(get_session)):
    """物理删除；组下有标签或标签被资产引用时禁删（409），改用停用"""
    tag = session.get(AssetTag, tag_id)
    if not tag:
        raise HTTPException(status_code=404, detail="标签未找到")

    if tag.is_group:
        children = session.exec(
            select(AssetTag).where(AssetTag.parent_id == tag_id)
        ).all()
        if children:
            raise HTTPException(
                status_code=409,
                detail=f"标签组下还有 {len(children)} 个标签，先移走或删除它们",
            )
    else:
        links = session.exec(
            select(AssetTagLink).where(AssetTagLink.tag_id == tag_id)
        ).all()
        if links:
            raise HTTPException(
                status_code=409,
                detail=f"标签被 {len(links)} 个资产引用，禁止删除；可改为停用（is_active=false）",
            )

    session.delete(tag)
    session.commit()
    return {"message": "删除成功"}
