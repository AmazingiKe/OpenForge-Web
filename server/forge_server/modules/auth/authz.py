# Forge Auth Module - Authorization (统一行级判定入口 v4)
#
# 职责: can / ensure_can — "持码 + scope(ALL/OWN)" 的唯一判定入口
# 场景:
#   - 路由层 require_permission 只验"持码"(OWN/ALL 都放行)
#   - service 层对带 owner 的资源调 ensure_can 做行级二次判定
# 可替换性:
#   - scope 档位扩展 (如未来 PROJECT) 只改本文件
#   - 业务侧禁止自行比对 created_by / owner_user_id, 一律走 ensure_can
#
# SUPER_ADMIN 无特判: seed "*" 展开即全码 scope=ALL, 自然通过

from typing import Optional

from fastapi import HTTPException, status
from sqlmodel import Session

from forge_server.modules.auth.constants import SCOPE_ALL, SCOPE_OWN
from forge_server.modules.auth.service import get_user_permissions
from forge_server.modules.organization.models import User


def can(
    session: Session,
    user: User,
    code: str,
    *,
    owner_id: Optional[str] = None,
    perms: Optional[dict[str, str]] = None,
) -> bool:
    """
    统一权限判定:
      - 不持码 → False
      - scope=ALL → True
      - scope=OWN → owner_id 非空且等于 user.id (owner_id 缺失视为拒绝, 保守原则)

    perms 传入时跳过查库 (复用 require_permission 写入 request.state.forge_perms 的结果)
    """
    if perms is None:
        _, perms = get_user_permissions(session, user.id)

    scope = perms.get(code)
    if scope is None:
        return False
    if scope == SCOPE_ALL:
        return True
    if scope == SCOPE_OWN:
        if owner_id is None:
            return False
        return owner_id == user.id
    # 未知 scope 值一律拒绝 (快速失败, 防脏数据放行)
    return False


def ensure_can(
    session: Session,
    user: User,
    code: str,
    *,
    owner_id: Optional[str] = None,
    perms: Optional[dict[str, str]] = None,
    detail: str = "无权操作该资源",
) -> None:
    """can() 为 False 时抛 403; service 层统一调这个"""
    if not can(session, user, code, owner_id=owner_id, perms=perms):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)
