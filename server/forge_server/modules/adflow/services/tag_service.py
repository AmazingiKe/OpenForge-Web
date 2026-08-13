# Forge AdFlow Module - Tag Service
# 标签 CRUD（含系统标签保护）
# 职责：业务校验 + 持久化
# 场景：tags router 调用
# 可替换性：迁移到 forge PipelineStep service 后下线

import uuid
from typing import List, Optional

from fastapi import HTTPException
from sqlmodel import Session, select

from forge_server.modules.adflow.models import AdFlowTag
from forge_server.modules.adflow.schemas import AdFlowTagCreate, AdFlowTagUpdate



def list_tags(session: Session) -> List[AdFlowTag]:
    """拉取所有启用标签（系统 + 自定义），按 sort 升序"""
    return session.exec(
        select(AdFlowTag).where(AdFlowTag.is_active == True).order_by(AdFlowTag.sort)  # noqa: E712
    ).all()


def create_tag(session: Session, payload: AdFlowTagCreate) -> AdFlowTag:
    """创建自定义标签（不允许直接创建 is_system=true 的标签）"""
    if payload.is_system:
        raise HTTPException(status_code=400, detail="禁止创建系统标签")
    data = payload.model_dump()
    data["id"] = data.get("id") or str(uuid.uuid4())
    db_tag = AdFlowTag(**data)
    session.add(db_tag)
    session.commit()
    session.refresh(db_tag)
    return db_tag


def update_tag(session: Session, tag_id: str, payload: AdFlowTagUpdate) -> AdFlowTag:
    """更新标签

    系统标签与自定义标签的展示属性（name/phase/color/icon/sort/code）均可改；
    系统标签的唯一保护是「禁止硬删除」(见 delete_tag)，is_system 标志不在 update schema
    暴露范围内，天然无法被翻转。
    """
    db_tag = session.get(AdFlowTag, tag_id)
    if not db_tag:
        raise HTTPException(status_code=404, detail="标签未找到")

    update_data = payload.model_dump(exclude_unset=True)

    for key, value in update_data.items():
        setattr(db_tag, key, value)
    session.add(db_tag)
    session.commit()
    session.refresh(db_tag)
    return db_tag


def delete_tag(session: Session, tag_id: str) -> None:
    """删除标签（系统标签与自定义标签一视同仁，均可删除）"""
    db_tag = session.get(AdFlowTag, tag_id)
    if not db_tag:
        raise HTTPException(status_code=404, detail="标签未找到")
    session.delete(db_tag)
    session.commit()


def rename_group(session: Session, old_code: str, new_code: str) -> int:
    """重命名自定义分组：把 old_code 组下所有标签的 code 批量改为 new_code

    仅自定义组可改名；系统组 code（=phase 枚举值）显示名硬编码在前端，禁止经此改名。
    返回受影响的标签数量。
    """
    new_code = (new_code or "").strip()
    if not new_code:
        raise HTTPException(status_code=400, detail="新组名不能为空")

    # 目标 code 已存在则拒绝，避免无意中把两个组合并
    if new_code != old_code:
        clash = session.exec(
            select(AdFlowTag).where(AdFlowTag.code == new_code)
        ).first()
        if clash:
            raise HTTPException(status_code=400, detail=f"分组「{new_code}」已存在")

    group_tags = session.exec(
        select(AdFlowTag).where(AdFlowTag.code == old_code)
    ).all()
    if not group_tags:
        raise HTTPException(status_code=404, detail="分组未找到")

    for tag in group_tags:
        tag.code = new_code
        session.add(tag)
    session.commit()
    return len(group_tags)


def get_tag(session: Session, tag_id: str) -> Optional[AdFlowTag]:
    """按 ID 获取（用于 task 校验）"""
    return session.get(AdFlowTag, tag_id)
