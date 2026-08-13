# Forge AdFlow API - Tags Router
#
# 职责: 标签字典 CRUD (系统标签 + 自定义标签)
# 场景: /api/v1/adflow/tags/*
# 可替换性:
#   - 路由守卫 (v4): guarded_router 自动挂 ADFLOW.{VIEW|EDIT} (GET→VIEW, 写→EDIT)
#   - 无行级 ownership: 标签是全局字典, 持 EDIT 即可改 (系统标签的保护在 service)

from typing import List

from fastapi import Depends
from sqlmodel import Session

from forge_server.core.database import get_session
from forge_server.modules.adflow.schemas import (
    AdFlowGroupRename,
    AdFlowTagCreate,
    AdFlowTagResponse,
    AdFlowTagUpdate,
)
from forge_server.modules.adflow.services import tag_service
from forge_server.modules.auth.guard import guarded_router

router = guarded_router("ADFLOW", label="广告排期", own_scope=True)


@router.get("", response_model=List[AdFlowTagResponse])
def get_tags(session: Session = Depends(get_session)):
    """获取所有标签（系统 + 自定义）"""
    return tag_service.list_tags(session)


@router.post(
    "",
    response_model=AdFlowTagResponse,
)
def create_tag(payload: AdFlowTagCreate, session: Session = Depends(get_session)):
    """创建自定义标签"""
    return tag_service.create_tag(session, payload)


@router.post(
    "/groups/rename",
)
def rename_group(payload: AdFlowGroupRename, session: Session = Depends(get_session)):
    """重命名自定义分组（批量改组下所有标签的 code）"""
    count = tag_service.rename_group(session, payload.old_code, payload.new_code)
    return {"renamed": count, "new_code": payload.new_code.strip()}


@router.patch(
    "/{tag_id}",
    response_model=AdFlowTagResponse,
)
def update_tag(
    tag_id: str, payload: AdFlowTagUpdate, session: Session = Depends(get_session)
):
    """更新标签（系统标签与自定义标签均可改展示属性）"""
    return tag_service.update_tag(session, tag_id, payload)


@router.delete(
    "/{tag_id}",
)
def delete_tag(tag_id: str, session: Session = Depends(get_session)):
    """删除标签（系统标签与自定义标签均可删除）"""
    tag_service.delete_tag(session, tag_id)
    return {"message": "删除成功"}
