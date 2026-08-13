# Forge API - Account / Preferences
#
# 职责: 读写当前登录用户的个人偏好（user_preferences 表）
# 场景:
#   - GET  /api/v1/account/preferences          拉取当前用户全部偏好
#   - GET  /api/v1/account/preferences/{key}    拉取单个 key 偏好
#   - PUT  /api/v1/account/preferences/{key}    写入/更新单个 key 偏好（upsert）
# 可替换性:
#   - key 语义由调用方定义，本路由机制层不关心 value 结构
#   - Key 注册表见 docs/backend/organization/user-preference-keys.md

from typing import Any, Literal

from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from forge_server.core.database import get_session
from forge_server.modules.auth.deps import get_current_user
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.organization.models import User, UserPreference
from forge_server.modules.organization.pref_keys import (
    TIMELINE_HIDDEN_DEPARTMENTS,
    TIMELINE_VIEW_SETTINGS,
)

import uuid


# ---------- 各 key 的 value schema（策略层，机制层不直接引用）----------

class TimelineHiddenDepartmentsValue(BaseModel):
    hiddenDeptIds: list[str]


class MinimapPositionValue(BaseModel):
    # minimap 浮动面板位置：锚定右下角的偏移（px），与前端 MinimapPosition 镜像
    right: float
    bottom: float


class TimelineViewSettingsValue(BaseModel):
    # 时间线视图个人设置聚合：minimap 显隐/位置 + 连接线样式
    # minimapPosition 为 None 表示默认右下角停靠
    minimapVisible: bool
    minimapPosition: MinimapPositionValue | None
    linkStyle: Literal["straight", "bezier", "orthogonal"]


# 合法 key → value schema 映射（写入时校验）
_KEY_SCHEMAS: dict[str, type[BaseModel]] = {
    TIMELINE_HIDDEN_DEPARTMENTS: TimelineHiddenDepartmentsValue,
    TIMELINE_VIEW_SETTINGS: TimelineViewSettingsValue,
}


# ---------- 请求/响应 ----------

class PreferenceItem(BaseModel):
    key: str
    value: Any


class UpsertPreferencePayload(BaseModel):
    value: Any
    version: int = 1  # 乐观锁版本（前端带上，后端校验后回写 +1）


# ---------- 路由 ----------

# v4 开放模式: 个人态数据, 全路由 auth_only, 不挂权限码
router = guarded_router()


@router.get("/preferences", response_model=list[PreferenceItem])
def get_all_preferences(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """拉取当前用户全部已存偏好"""
    prefs = session.exec(
        select(UserPreference).where(UserPreference.user_id == user.id)
    ).all()
    return [PreferenceItem(key=p.key, value=p.value) for p in prefs]


@router.get("/preferences/{key:path}", response_model=PreferenceItem)
def get_preference(
    key: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """拉取当前用户单个 key 的偏好，不存在时 404"""
    pref = session.exec(
        select(UserPreference).where(
            UserPreference.user_id == user.id,
            UserPreference.key == key,
        )
    ).first()
    if pref is None:
        raise HTTPException(status_code=404, detail=f"preference key '{key}' not found")
    return PreferenceItem(key=pref.key, value=pref.value)


@router.put("/preferences/{key:path}", response_model=PreferenceItem)
def upsert_preference(
    key: str,
    payload: UpsertPreferencePayload,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """写入/更新单个 key 偏好（upsert）；key 必须在注册表中"""
    schema = _KEY_SCHEMAS.get(key)
    if schema is None:
        raise HTTPException(status_code=400, detail=f"未注册的 preference key: '{key}'")

    # value 结构校验（Pydantic 策略层）
    try:
        validated = schema.model_validate(payload.value)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    pref = session.exec(
        select(UserPreference).where(
            UserPreference.user_id == user.id,
            UserPreference.key == key,
        )
    ).first()

    if pref is None:
        pref = UserPreference(
            id=str(uuid.uuid4()),
            user_id=user.id,
            key=key,
            value=validated.model_dump(),
            version=1,
        )
        session.add(pref)
    else:
        pref.value = validated.model_dump()
        pref.version = pref.version + 1

    session.commit()
    session.refresh(pref)
    return PreferenceItem(key=pref.key, value=pref.value)
