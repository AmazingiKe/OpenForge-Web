# Forge API - Organization Module - Outsource Categories Router
# 外包业务分类 CRUD

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.organization.models import OutsourceCategory
from forge_server.modules.organization.schemas import (
    OutsourceCategoryCreate,
    OutsourceCategoryUpdate,
    OutsourceCategoryResponse
)

# v4: 外包业务分类是全页面共用基础字典, 读端 auth_only 防连锁 403; 写归 SETTINGS.EDIT
router = guarded_router("SETTINGS", label="系统设置")


def _build_materialized_path(session: Session, parent_id: str | None, self_id: str) -> str:
    """构建 materialized_path（全程用 id 拼接，code 改名不影响 path）

    格式约定：
        根节点    /<self_id>
        子节点    <parent.materialized_path>/<self_id>
    """
    if not parent_id:
        return f"/{self_id}"

    parent = session.get(OutsourceCategory, parent_id)
    if not parent:
        raise HTTPException(status_code=400, detail=f"父级分类 {parent_id} 不存在")

    return f"{parent.materialized_path}/{self_id}"


def _depth_of(materialized_path: str) -> int:
    """由物化路径推导层级深度（根节点 depth=1，与 path 段数一致）"""
    return len(materialized_path.strip("/").split("/"))


def _update_descendants_path(session: Session, parent_id: str, new_parent_path: str):
    """节点路径变更时，级联重算所有子孙的 materialized_path / depth（用 id 重拼）"""
    children = session.exec(
        select(OutsourceCategory).where(OutsourceCategory.parent_id == parent_id)
    ).all()

    for child in children:
        child.materialized_path = f"{new_parent_path}/{child.id}"
        child.depth = _depth_of(child.materialized_path)
        session.add(child)
        # 递归更新孙节点（用刚算出的子节点新路径作为下一层父路径）
        _update_descendants_path(session, child.id, child.materialized_path)


@router.get("", response_model=List[OutsourceCategoryResponse], auth_only=True)
def get_outsource_categories(session: Session = Depends(get_session)):
    """获取所有外包业务分类"""
    return session.exec(select(OutsourceCategory)).all()


@router.post("", response_model=OutsourceCategoryResponse)
def create_outsource_category(
    category: OutsourceCategoryCreate,
    session: Session = Depends(get_session)
):
    """创建单个外包业务分类（materialized_path / depth 由后端自动计算）"""
    # 先算好物化路径与深度，再构造 ORM 实体，避免 nullable=False 校验中间态
    payload = category.model_dump(exclude={"materialized_path", "depth"})
    path = _build_materialized_path(session, category.parent_id, category.id)
    payload["materialized_path"] = path
    payload["depth"] = _depth_of(path)
    db_category = OutsourceCategory(**payload)
    session.add(db_category)
    session.commit()
    session.refresh(db_category)
    return db_category


@router.post("/batch", response_model=List[OutsourceCategoryResponse])
def create_outsource_categories_batch(
    categories: List[OutsourceCategoryCreate],
    session: Session = Depends(get_session)
):
    """批量创建外包业务分类（materialized_path / depth 由后端自动计算）

    注意：单次批量内不支持父子互相依赖，父级须已存在于库中，否则按"父级不存在"快速失败。
    """
    db_categories = []
    for c in categories:
        payload = c.model_dump(exclude={"materialized_path", "depth"})
        path = _build_materialized_path(session, c.parent_id, c.id)
        payload["materialized_path"] = path
        payload["depth"] = _depth_of(path)
        db_categories.append(OutsourceCategory(**payload))
    session.add_all(db_categories)
    session.commit()
    for c in db_categories:
        session.refresh(c)
    return db_categories


@router.put("/{category_id}", response_model=OutsourceCategoryResponse)
def update_outsource_category(
    category_id: str,
    category: OutsourceCategoryUpdate,
    session: Session = Depends(get_session)
):
    """更新外包业务分类"""
    db_category = session.get(OutsourceCategory, category_id)
    if not db_category:
        raise HTTPException(status_code=404, detail="外包业务分类未找到")

    # exclude_unset 已保证只含前端显式传入的字段, 直接 setattr;
    # parent_id 显式传 null 表示提升为顶级, 不能再用 "非 None 才写" 跳过
    update_data = category.model_dump(exclude_unset=True)
    parent_changed = "parent_id" in update_data and update_data["parent_id"] != db_category.parent_id

    for key, value in update_data.items():
        setattr(db_category, key, value)

    # 仅父级变更 → 重算自身及子孙的 path/depth（path 全程用 id，code 改名无需重算）
    if parent_changed:
        new_path = _build_materialized_path(session, db_category.parent_id, db_category.id)
        db_category.materialized_path = new_path
        db_category.depth = _depth_of(new_path)
        _update_descendants_path(session, db_category.id, new_path)

    session.add(db_category)
    session.commit()
    session.refresh(db_category)
    return db_category


@router.delete("/{category_id}")
def delete_outsource_category(category_id: str, session: Session = Depends(get_session)):
    """删除外包业务分类"""
    db_category = session.get(OutsourceCategory, category_id)
    if not db_category:
        raise HTTPException(status_code=404, detail="外包业务分类未找到")

    session.delete(db_category)
    session.commit()
    return {"message": "删除成功"}
