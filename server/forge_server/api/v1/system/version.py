"""
职责: 暴露当前/历史 AppVersion 给前端 (前端轮询比对 build_uuid 触发刷新提示)
场景: GET /api/v1/system/version (当前) / GET /api/v1/system/versions (历史)
可替换性: 当前版本来自 BUILD_INFO (进程级单例), 历史来自 app_versions 表
"""
from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from fastapi import Depends
from pydantic import BaseModel
from sqlmodel import Session, select

from forge_server.core.build_info import BUILD_INFO
from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.system.models import AppVersion


# 历史列表最大返回条数 (避免极端情况下整表 dump)
HISTORY_LIMIT = 200


# v4 开放模式: 版本号是前端热更新轮询数据, 全路由 public (未登录也要能比对 build_uuid)
router = guarded_router()


class AppVersionResponse(BaseModel):
    """对外版本响应 schema (snake_case, 与前端 systemVersionApi 字段对齐)"""
    version: str
    build_uuid: str
    built_at: datetime
    git_commit: Optional[str] = None
    released_at: Optional[datetime] = None


def _serialize(row: AppVersion) -> AppVersionResponse:
    return AppVersionResponse(
        version=row.version,
        build_uuid=row.build_uuid,
        built_at=row.built_at,
        git_commit=row.git_commit,
        released_at=row.released_at,
    )


@router.get("/version", response_model=AppVersionResponse, public=True)
def get_current_version(session: Session = Depends(get_session)) -> AppVersionResponse:
    """返回当前进程加载的版本 (优先从 DB 取 released_at, fallback 用 BUILD_INFO)"""
    row = session.exec(
        select(AppVersion).where(AppVersion.build_uuid == BUILD_INFO.build_uuid)
    ).first()
    if row is not None:
        return _serialize(row)
    # DB 还没写入 (启动时 write 失败 / DB 未连) → 直接吐 BUILD_INFO
    return AppVersionResponse(
        version=BUILD_INFO.version,
        build_uuid=BUILD_INFO.build_uuid,
        built_at=BUILD_INFO.built_at,
        git_commit=BUILD_INFO.git_commit,
        released_at=None,
    )


@router.get("/versions", response_model=List[AppVersionResponse], public=True)
def list_versions(session: Session = Depends(get_session)) -> List[AppVersionResponse]:
    """历史版本列表, 按 released_at desc, 上限 HISTORY_LIMIT 条"""
    stmt = select(AppVersion).order_by(AppVersion.released_at.desc()).limit(HISTORY_LIMIT)
    rows = session.exec(stmt).all()
    return [_serialize(r) for r in rows]
