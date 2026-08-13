# Forge API - Asset Module - Library Router
# 资产库读端 + 打标 + 删除
# v4 开放模式：登录即可（与 /asset 页面门控现状一致）

from typing import List, Optional

from fastapi import Depends, HTTPException, Query
from sqlmodel import Session, select

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.asset.models import AssetItem, AssetProject, AssetTag, AssetTagLink
from forge_server.modules.asset.schemas import (
    AssetItemResponse,
    AssetProjectResponse,
    AssetProjectUpdate,
    AssetTagsSetRequest,
)
from forge_server.modules.storage.base import FileStorage
from forge_server.modules.storage.deps import get_storage
from forge_server.modules.storage.keys import is_managed_key

router = guarded_router()


def _build_response(
    item: AssetItem,
    tag_ids: List[str],
    storage: FileStorage,
) -> AssetItemResponse:
    thumbnail_url: Optional[str] = None
    if item.thumbnail_key:
        thumbnail_url = storage.url(item.thumbnail_key)

    formats: List[str] = []
    if item.formats:
        formats = item.formats.split(",")

    return AssetItemResponse(
        id=item.id,
        name=item.name,
        category=item.category,
        pipeline_step=item.pipeline_step,
        step_detail=item.step_detail,
        project_code=item.project_code,
        version=item.version,
        published_at=item.published_at,
        latest_dir=item.latest_dir,
        thumbnail=thumbnail_url,
        formats=formats,
        source=item.source,
        tag_ids=tag_ids,
    )


def _load_tag_ids(session: Session, asset_ids: List[str]) -> dict[str, List[str]]:
    """批量取资产 → 标签 id 映射（一次查询，避免 N+1）"""
    mapping: dict[str, List[str]] = {}
    if not asset_ids:
        return mapping
    links = session.exec(
        select(AssetTagLink).where(AssetTagLink.asset_id.in_(asset_ids))  # type: ignore[attr-defined]
    ).all()
    for link in links:
        mapping.setdefault(link.asset_id, []).append(link.tag_id)
    return mapping


@router.get("", response_model=List[AssetItemResponse])
def list_assets(
    category: Optional[str] = None,
    project_code: Optional[str] = None,
    search: Optional[str] = None,
    tag_ids: Optional[List[str]] = Query(default=None),
    session: Session = Depends(get_session),
    storage: FileStorage = Depends(get_storage),
):
    """资产列表：category / project / search 过滤在库内做，tag 交集过滤在内存做（量小）"""
    stmt = select(AssetItem)
    if category:
        stmt = stmt.where(AssetItem.category == category)
    if project_code:
        stmt = stmt.where(AssetItem.project_code == project_code)
    items = session.exec(stmt).all()

    if search:
        q = search.lower()
        filtered: List[AssetItem] = []
        for item in items:
            if q in item.name.lower() or q in item.project_code.lower():
                filtered.append(item)
        items = filtered

    tag_map = _load_tag_ids(session, [item.id for item in items])

    if tag_ids:
        required = set(tag_ids)
        filtered = []
        for item in items:
            if required.issubset(set(tag_map.get(item.id, []))):
                filtered.append(item)
        items = filtered

    return [_build_response(item, tag_map.get(item.id, []), storage) for item in items]


@router.get("/projects", response_model=List[AssetProjectResponse])
def list_asset_projects(session: Session = Depends(get_session)):
    """来源项目列表（asset_projects 登记表 + 资产计数）"""
    projects = session.exec(
        select(AssetProject).order_by(AssetProject.code)  # type: ignore[arg-type]
    ).all()

    counts: dict[str, int] = {}
    codes = session.exec(select(AssetItem.project_code)).all()
    for code in codes:
        counts[code] = counts.get(code, 0) + 1

    responses: List[AssetProjectResponse] = []
    for proj in projects:
        last_scanned: str | None = None
        if proj.last_scanned_at:
            last_scanned = proj.last_scanned_at.strftime("%Y-%m-%d %H:%M:%S")
        responses.append(AssetProjectResponse(
            id=proj.id,
            code=proj.code,
            name=proj.name,
            root_path=proj.root_path,
            last_scanned_at=last_scanned,
            asset_count=counts.get(proj.code, 0),
        ))
    return responses


@router.put("/projects/{project_id}", response_model=AssetProjectResponse)
def update_asset_project(
    project_id: str,
    payload: AssetProjectUpdate,
    session: Session = Depends(get_session),
):
    """改项目展示名（code / 路径 / 扫描时间由扫描流程维护，不开放）"""
    proj = session.get(AssetProject, project_id)
    if not proj:
        raise HTTPException(status_code=404, detail="项目未找到")

    proj.name = payload.name
    session.add(proj)
    session.commit()
    session.refresh(proj)

    count = 0
    codes = session.exec(select(AssetItem.project_code)).all()
    for code in codes:
        if code == proj.code:
            count += 1

    last_scanned: str | None = None
    if proj.last_scanned_at:
        last_scanned = proj.last_scanned_at.strftime("%Y-%m-%d %H:%M:%S")

    return AssetProjectResponse(
        id=proj.id,
        code=proj.code,
        name=proj.name,
        root_path=proj.root_path,
        last_scanned_at=last_scanned,
        asset_count=count,
    )


@router.get("/{asset_id}", response_model=AssetItemResponse)
def get_asset(
    asset_id: str,
    session: Session = Depends(get_session),
    storage: FileStorage = Depends(get_storage),
):
    item = session.get(AssetItem, asset_id)
    if not item:
        raise HTTPException(status_code=404, detail="资产未找到")
    tag_map = _load_tag_ids(session, [item.id])
    return _build_response(item, tag_map.get(item.id, []), storage)


@router.put("/{asset_id}/tags", response_model=AssetItemResponse)
def set_asset_tags(
    asset_id: str,
    payload: AssetTagsSetRequest,
    session: Session = Depends(get_session),
    storage: FileStorage = Depends(get_storage),
):
    """整体替换资产标签集合（只允许挂非分组、启用中的标签）"""
    item = session.get(AssetItem, asset_id)
    if not item:
        raise HTTPException(status_code=404, detail="资产未找到")

    for tag_id in payload.tag_ids:
        tag = session.get(AssetTag, tag_id)
        if not tag:
            raise HTTPException(status_code=400, detail=f"标签 {tag_id} 不存在")
        if tag.is_group:
            raise HTTPException(status_code=400, detail=f"{tag.name} 是分组节点，不能直接挂到资产")
        if not tag.is_active:
            raise HTTPException(status_code=400, detail=f"标签 {tag.name} 已停用")

    old_links = session.exec(
        select(AssetTagLink).where(AssetTagLink.asset_id == asset_id)
    ).all()
    for link in old_links:
        session.delete(link)
    for tag_id in payload.tag_ids:
        session.add(AssetTagLink(asset_id=asset_id, tag_id=tag_id))

    session.commit()
    return _build_response(item, payload.tag_ids, storage)


@router.delete("/{asset_id}")
def delete_asset(
    asset_id: str,
    session: Session = Depends(get_session),
    storage: FileStorage = Depends(get_storage),
):
    """删除资产记录 + 标签关联 + 托管缩略图（不碰 NAS 源文件）"""
    item = session.get(AssetItem, asset_id)
    if not item:
        raise HTTPException(status_code=404, detail="资产未找到")

    links = session.exec(
        select(AssetTagLink).where(AssetTagLink.asset_id == asset_id)
    ).all()
    for link in links:
        session.delete(link)

    if item.thumbnail_key and is_managed_key(item.thumbnail_key):
        storage.delete(item.thumbnail_key)

    session.delete(item)
    session.commit()
    return {"message": "删除成功"}
