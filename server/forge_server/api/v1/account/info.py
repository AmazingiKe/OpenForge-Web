# Forge API - Account / Info
#
# 职责: 返回当前登录用户的身份 + 扁平权限码列表
# 场景:
#   - GET /api/v1/account/info  前端 AuthContext 启动期拉这条判定登录态
# 可替换性:
#   - URL 改动只影响本文件 + 前端 shared/api/account
#   - 权限聚合走 auth_service.get_user_permissions, 切策略不动本路由
# 设计:
#   - /auth/* 留动作 (login/logout/register/change-password)
#   - /account/* 留状态 (info/avatar/preferences/sessions)
#     原 GET /auth/me 因为是"状态读取"而非"认证动作", 迁至 /account/info

from fastapi import Depends
from sqlmodel import Session

from forge_server.core.database import get_session
from forge_server.modules.auth import service as auth_service
from forge_server.modules.auth.deps import get_current_user
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.auth.schemas import CurrentUserResponse
from forge_server.modules.organization.models import User

# v4 开放模式: 个人态数据, 全路由 auth_only, 不挂权限码
router = guarded_router()


@router.get("/info", response_model=CurrentUserResponse)
def get_account_info(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """当前登录用户身份 + 扁平权限码列表"""
    # perms 是 {code: scope}; permissions 字段保持扁平码列表, scope 走增量字段
    role_codes, perms = auth_service.get_user_permissions(session, user.id)
    return CurrentUserResponse(
        user_id=user.id,
        name=user.name,
        nickname=user.nickname,
        email=user.email,
        phone=user.phone,
        avatar=user.avatar,
        department_id=user.department_id,
        level_id=user.level_id,
        is_active=user.is_active,
        is_pending_approval=user.is_pending_approval,
        role_codes=role_codes,
        permissions=list(perms.keys()),
        permission_scopes=perms,
    )
