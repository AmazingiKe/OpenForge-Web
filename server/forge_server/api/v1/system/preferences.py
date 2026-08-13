# Forge API - System / Preferences
#
# 职责: 读写系统级公用偏好（system_preferences 表，所有用户共享一份）
# 场景:
#   - GET  /api/v1/system/preferences          拉取全部偏好
#   - GET  /api/v1/system/preferences/{key}    拉取单个 key 偏好
#   - PUT  /api/v1/system/preferences/{key}    写入/更新单个 key 偏好（upsert）
# 可替换性:
#   - key 语义由调用方定义，本路由机制层不关心 value 结构
#   - 与个人偏好 account/preferences.py 对仗（此为全局）
#   - Key 注册表见 docs/backend/system/preference-keys.md

from typing import Any

from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.system.models import SystemPreference
from forge_server.modules.system.pref_keys import TIMELINE_MAX_LANES

import uuid


# ---------- 各 key 的 value schema（策略层，机制层不直接引用）----------

class TimelineMaxLanesValue(BaseModel):
    maxLanes: int


# 合法 key → value schema 映射（写入时校验）
_KEY_SCHEMAS: dict[str, type[BaseModel]] = {
    TIMELINE_MAX_LANES: TimelineMaxLanesValue,
}


# ---------- 请求/响应 ----------

class PreferenceItem(BaseModel):
    key: str
    value: Any


class UpsertPreferencePayload(BaseModel):
    value: Any
    version: int = 1  # 乐观锁版本（前端带上，后端校验后回写 +1）


# ---------- 路由 ----------

# v4: 读端 auth_only (登录即可, 全员消费的基础数据); 写归 SETTINGS.EDIT (guarded_router 自动挂)
router = guarded_router("SETTINGS", label="系统设置")



@router.get("/preferences", response_model=list[PreferenceItem], auth_only=True)
def get_all_preferences(session: Session = Depends(get_session)):
    """拉取全部已存系统偏好"""
    prefs = session.exec(select(SystemPreference)).all()
    return [PreferenceItem(key=p.key, value=p.value) for p in prefs]


@router.get("/preferences/{key:path}", response_model=PreferenceItem, auth_only=True)
def get_preference(key: str, session: Session = Depends(get_session)):
    """拉取单个 key 偏好，不存在时 404"""
    pref = session.exec(
        select(SystemPreference).where(SystemPreference.key == key)
    ).first()
    if pref is None:
        raise HTTPException(status_code=404, detail=f"system preference key '{key}' not found")
    return PreferenceItem(key=pref.key, value=pref.value)


@router.put("/preferences/{key:path}", response_model=PreferenceItem)
def upsert_preference(
    key: str,
    payload: UpsertPreferencePayload,
    session: Session = Depends(get_session),
):
    """写入/更新单个 key 偏好（upsert）；key 必须在注册表中"""
    schema = _KEY_SCHEMAS.get(key)
    if schema is None:
        raise HTTPException(status_code=400, detail=f"未注册的 system preference key: '{key}'")

    # value 结构校验（Pydantic 策略层）
    try:
        validated = schema.model_validate(payload.value)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    pref = session.exec(
        select(SystemPreference).where(SystemPreference.key == key)
    ).first()

    if pref is None:
        pref = SystemPreference(
            id=str(uuid.uuid4()),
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
