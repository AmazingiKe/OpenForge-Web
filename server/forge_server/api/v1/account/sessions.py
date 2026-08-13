# Forge API - Account / Sessions (登录设备管理)
#
# 职责: 当前用户的活跃会话「列出 / 远程吊销」
# 场景:
#   - GET    /api/v1/account/sessions             前端「登录设备」页列出所有在线会话
#   - DELETE /api/v1/account/sessions/{session_id} 远程退出某台设备
# 可替换性:
#   - 业务逻辑全在 auth_service (list_active_sessions / revoke_own_session), 本路由仅做 HTTP 包装
#   - 归属校验内置 service 层, 越权吊销他人会话一律回 404
# 设计:
#   - /account/* 留状态读 + 自身会话维护, 与 /auth/* 动作类区分
#   - 当前会话不在此处吊销 (会把自己踢下线), 引导走右上角「退出登录」

from fastapi import Depends, HTTPException, Response, status
from sqlmodel import Session

from forge_server.core.database import get_session
from forge_server.modules.auth import service as auth_service
from forge_server.modules.auth.deps import get_current_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.auth.models import UserSession
from forge_server.modules.auth.schemas import SessionItem
from forge_server.modules.organization.models import User

# v4 开放模式: 个人态数据, 全路由 auth_only, 不挂权限码
router = guarded_router()


@router.get("/sessions", response_model=list[SessionItem])
def list_my_sessions(
    current: tuple[User, UserSession] = Depends(get_current_session),
    session: Session = Depends(get_session),
):
    """列出当前用户所有「未吊销 + 未过期」会话, 标记本次请求所用会话"""
    user, current_session = current
    rows = auth_service.list_active_sessions(session, user.id)
    result: list[SessionItem] = []
    for row in rows:
        result.append(
            SessionItem(
                session_id=row.id,
                client_kind=row.client_kind,
                user_agent=row.user_agent,
                ip_address=row.ip_address,
                issued_at=row.issued_at,
                last_seen_at=row.last_seen_at,
                is_current=(row.id == current_session.id),
            )
        )
    return result


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_my_session(
    session_id: str,
    current: tuple[User, UserSession] = Depends(get_current_session),
    session: Session = Depends(get_session),
):
    """远程退出指定设备 (仅限本人会话); 当前会话拒绝, 引导走退出登录"""
    user, current_session = current
    if session_id == current_session.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="当前设备请使用右上角「退出登录」",
        )
    hit = auth_service.revoke_own_session(
        session, user.id, session_id, reason="USER_REVOKED"
    )
    if not hit:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="会话不存在")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
