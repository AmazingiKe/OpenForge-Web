# Forge Auth Module - Router v2
#
# 职责：暴露 §6 设计中的 web 端 auth API
# 场景：登录 / 注册 / 改密 / 审批 / 当前用户
# 可替换性：业务逻辑全部下沉到 service.py，本文件只做 HTTP 转换 + Cookie 操作

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlmodel import Session

from forge_core.logger import logger
from forge_server.core.config import config
from forge_server.core.database import get_session
from forge_server.modules.auth import service as auth_service
from forge_server.modules.auth.deps import (
    get_current_session,
    get_current_user,
    require_permission,
)
from forge_server.modules.auth.models import UserSession
from forge_server.modules.auth.schemas import (
    ApproveUserRequest,
    ChangePasswordRequest,
    LoginRequest,
    LoginResponse,
    NeedsInitialPasswordResponse,
    PendingUserItem,
    RegisterRequest,
    RegisterResponse,
    SetupPasswordRequest,
)
from forge_server.modules.auth.service import AuthError, NeedsInitialPasswordSignal
from forge_server.modules.organization.models import User

router = APIRouter()


def _set_session_cookie(response: Response, raw_token: str, ttl_seconds: int) -> None:
    """统一 Cookie 设置：HttpOnly + Secure (按配置) + SameSite=Lax"""
    response.set_cookie(
        key=config.SESSION_COOKIE_NAME,
        value=raw_token,
        max_age=ttl_seconds,
        httponly=True,
        secure=config.SESSION_COOKIE_SECURE,
        samesite="lax",
        path="/",
    )


def _clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        key=config.SESSION_COOKIE_NAME,
        path="/",
    )


def _to_auth_error(e: AuthError) -> HTTPException:
    return HTTPException(status_code=e.status, detail={"code": e.code, "message": e.message})


# ============================================================
# 登录 / 登出
# ============================================================


@router.post("/login")
def login(
    req: LoginRequest,
    request: Request,
    response: Response,
    session: Session = Depends(get_session),
):
    """
    Web 登录: 邮箱 + 密码

    正常成功 → 200 LoginResponse + Set-Cookie
    账号无 credential → 200 NeedsInitialPasswordResponse (引导前端走设密分支)
    其它失败 → 4xx AuthError
    """
    try:
        user, raw_token, ttl = auth_service.login_with_password(
            session,
            email=req.email,
            password=req.password,
            user_agent=request.headers.get("user-agent"),
            ip=request.client.host if request.client else None,
        )
    except NeedsInitialPasswordSignal as signal:
        # 非错误分支: 引导前端切换为设密卡片, 不发 session cookie
        return NeedsInitialPasswordResponse(
            user_id=signal.user_id,
            setup_token=signal.setup_token,
            expires_in=signal.ttl_seconds,
        )
    except AuthError as e:
        raise _to_auth_error(e)

    _set_session_cookie(response, raw_token, ttl)
    return LoginResponse(user_id=user.id, expires_in=ttl)


@router.post("/setup-password", response_model=LoginResponse)
def setup_password(
    req: SetupPasswordRequest,
    request: Request,
    response: Response,
    session: Session = Depends(get_session),
):
    """
    首次设密: 凭一次性 setup_token 设新密码, 成功立即发 session cookie

    安全保证: token 只能用一次, 24h 过期; 校验失败统一报 INVALID_SETUP_TOKEN
    不区分原因 (避免向攻击者透露 token 状态).
    """
    try:
        user, raw_session, ttl = auth_service.setup_initial_password(
            session,
            raw_token=req.setup_token,
            new_password=req.new_password,
            user_agent=request.headers.get("user-agent"),
            ip=request.client.host if request.client else None,
        )
    except AuthError as e:
        raise _to_auth_error(e)

    _set_session_cookie(response, raw_session, ttl)
    return LoginResponse(user_id=user.id, expires_in=ttl)


@router.post("/logout")
def logout(
    response: Response,
    current: tuple[User, UserSession] = Depends(get_current_session),
    session: Session = Depends(get_session),
):
    """主动登出当前会话"""
    _, sess_row = current
    auth_service.revoke_session(session, sess_row.id, reason="USER_LOGOUT")
    _clear_session_cookie(response)
    return {"ok": True}


# ============================================================
# 注册 / 审批
# ============================================================


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
def register(req: RegisterRequest, session: Session = Depends(get_session)):
    """自助注册：创建待审批账号"""
    try:
        user = auth_service.register(
            session,
            real_name=req.real_name,
            nickname=req.nickname,
            email=req.email,
            password=req.password,
        )
    except AuthError as e:
        raise _to_auth_error(e)
    return RegisterResponse(user_id=user.id)


@router.get(
    "/pending-users",
    response_model=list[PendingUserItem],
    dependencies=[Depends(require_permission("FLOW.TEAM.EDIT"))],
)
def list_pending_users(session: Session = Depends(get_session)):
    """待审批用户列表"""
    users = auth_service.list_pending_users(session)
    return [
        PendingUserItem(
            user_id=u.id,
            name=u.name,
            nickname=u.nickname,
            email=u.email,
            created_at=u.created_at,
        )
        for u in users
    ]


@router.post(
    "/approve/{user_id}",
    dependencies=[Depends(require_permission("FLOW.TEAM.EDIT"))],
)
def approve_user(
    user_id: str,
    req: ApproveUserRequest,
    operator: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """审批通过：补部门 / 职级 / 角色"""
    try:
        auth_service.approve_user(
            session,
            user_id,
            department_id=req.department_id,
            level_id=req.level_id,
            role_id=req.role_id,
            granted_by=operator.id,
        )
    except AuthError as e:
        raise _to_auth_error(e)
    return {"ok": True}


@router.post(
    "/reject/{user_id}",
    dependencies=[Depends(require_permission("FLOW.TEAM.EDIT"))],
)
def reject_user(
    user_id: str,
    session: Session = Depends(get_session),
):
    """审批拒绝 = 归档 (is_active=false + is_pending_approval=false), 不删行"""
    try:
        auth_service.reject_user(session, user_id)
    except AuthError as e:
        raise _to_auth_error(e)
    return {"ok": True}


# ============================================================
# 改密 (其他: 当前用户读取已迁至 GET /account/info)
# ============================================================


@router.post("/change-password")
def change_password(
    req: ChangePasswordRequest,
    current: tuple[User, UserSession] = Depends(get_current_session),
    session: Session = Depends(get_session),
):
    """改密码：老 credential revoke + 新 insert + 踢其他会话"""
    user, sess_row = current
    try:
        auth_service.change_password(
            session,
            user_id=user.id,
            old_password=req.old_password,
            new_password=req.new_password,
            current_session_id=sess_row.id,
        )
    except AuthError as e:
        raise _to_auth_error(e)
    return {"ok": True}
