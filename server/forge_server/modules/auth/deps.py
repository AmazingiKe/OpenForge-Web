# Forge Auth Module - 认证依赖 v2
#
# 职责：从请求中解析当前会话并注入 current_user
# 场景：所有需要登录的路由依赖；高危路由额外用 require_permission 守卫
# 可替换性：
#   - v2 主路径：Cookie 中的 forge_session（sessionId）→ user_sessions 表查询
#   - 向后兼容：旧 Bearer JWT 仍支持，等业务全切到 Cookie 后再下线
#   - 内部 API：FORGE_API_KEYS 白名单
#
# 设计原则：dev = prod 行为一致。不提供"无声放行"开发后门，
# 否则真实登录链路问题会被掩盖（参见事故复盘 AUTH_ENABLED 后门）。

from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import jwt
from jwt.exceptions import InvalidTokenError
from sqlmodel import Session

from forge_server.core.config import config
from forge_server.core.database import get_session
from forge_server.modules.auth.models import UserSession
from forge_server.modules.auth.service import resolve_session
from forge_server.modules.organization.models import User

# Bearer Token：仅用于向后兼容旧 JWT；新接入走 Cookie
security = HTTPBearer(auto_error=False)


# ============================================================
# 旧 JWT 工具（暂留，等切完下线）
# ============================================================


def create_access_token(user_id: str) -> str:
    """[Deprecated] 签发 JWT；保留是因为 wecom_service 等可能还在用"""
    expire = datetime.utcnow() + timedelta(hours=config.JWT_EXPIRE_HOURS)
    payload = {"sub": user_id, "exp": expire}
    return jwt.encode(payload, config.JWT_SECRET_KEY, algorithm=config.JWT_ALGORITHM)


def decode_token(token: str) -> Optional[str]:
    """[Deprecated] 解析 JWT，返回 user_id（sub），失败 None"""
    try:
        payload = jwt.decode(
            token,
            config.JWT_SECRET_KEY,
            algorithms=[config.JWT_ALGORITHM],
        )
        return payload.get("sub")
    except InvalidTokenError:
        return None


# ============================================================
# v2 主路径
# ============================================================


def _extract_session_token(request: Request) -> Optional[str]:
    """从 Cookie 拿 sessionId；fallback 到 Authorization: DcpSession <token>"""
    cookie_val = request.cookies.get(config.SESSION_COOKIE_NAME)
    if cookie_val:
        return cookie_val
    # DCC 客户端可用专用 Authorization scheme
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("dcpsession "):
        return auth_header.split(" ", 1)[1].strip()
    return None


def _resolve_user_from_session(
    request: Request, session: Session
) -> tuple[Optional[User], Optional[UserSession]]:
    """v2：从 Cookie sessionId 解析 user"""
    raw_token = _extract_session_token(request)
    if not raw_token:
        return None, None
    sess_row = resolve_session(session, raw_token)
    if not sess_row:
        return None, None
    user = session.get(User, sess_row.user_id)
    if not user or not user.is_active:
        return None, None
    return user, sess_row


def _resolve_user_from_jwt(
    credentials: Optional[HTTPAuthorizationCredentials], session: Session
) -> Optional[User]:
    """向后兼容：旧 Bearer JWT"""
    if not credentials or not credentials.credentials:
        return None
    user_id = decode_token(credentials.credentials)
    if not user_id:
        return None
    user = session.get(User, user_id)
    if not user or not user.is_active:
        return None
    return user


def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    session: Session = Depends(get_session),
) -> User:
    """主认证依赖：优先 v2 Cookie sessionId，fallback 旧 Bearer JWT"""
    # v2 Cookie
    user, _ = _resolve_user_from_session(request, session)
    if user:
        return user

    # 兼容旧 JWT
    user = _resolve_user_from_jwt(credentials, session)
    if user:
        return user

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="未登录或会话已过期",
        headers={"WWW-Authenticate": "Cookie"},
    )


def get_current_session(
    request: Request,
    session: Session = Depends(get_session),
) -> tuple[User, UserSession]:
    """
    主认证依赖增强版：同时返回 User + UserSession
    用于 logout / change-password 需要知道当前 session_id 的场景
    """
    user, sess_row = _resolve_user_from_session(request, session)
    if not user or not sess_row:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="未登录或会话已过期",
        )
    return user, sess_row


def get_current_user_optional(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    session: Session = Depends(get_session),
) -> Optional[User]:
    """可选认证依赖：未登录返回 None；用于支持匿名访问的接口"""
    user, _ = _resolve_user_from_session(request, session)
    if user:
        return user
    return _resolve_user_from_jwt(credentials, session)


# ============================================================
# 权限守卫（路由级）
# ============================================================


def require_permission(*permission_codes: str):
    """
    生成"必须持有以下任一权限"的 FastAPI dependency

    v4 语义：路由层只验"持码"（scope OWN/ALL 都放行），
    行级 OWN 二次判定由 service 层 authz.ensure_can 完成；
    查到的 {code: scope} 缓存进 request.state.forge_perms 供同请求复用（避免二次查库）

    用法（业务路由禁止直接用，一律走 guard.guarded_router 自动挂码）：
        @router.put("/projects", dependencies=[Depends(require_permission("FLOW.PROJECTS.EDIT"))])
    """
    from forge_server.modules.auth.service import get_user_permissions

    def _dep(
        request: Request,
        user: User = Depends(get_current_user),
        session: Session = Depends(get_session),
    ) -> User:
        _, perms = get_user_permissions(session, user.id)
        request.state.forge_perms = perms
        if not any(code in perms for code in permission_codes):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"无权访问，需要权限：{' / '.join(permission_codes)}",
            )
        return user

    # 守卫断言标记: scripts/server/forge_server/auth/verify_route_guards.py
    # 内省 FastAPI dependant 树时凭此识别"该路由真实挂了哪些权限码"
    _dep.__forge_required_codes__ = permission_codes
    return _dep
