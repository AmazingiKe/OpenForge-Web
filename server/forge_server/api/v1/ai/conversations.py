# AI 助手会话持久化接口
# 职责: 浮窗对话整包快照的增删查改（个人态：仅本人可读写自己的会话）。
# 机制/策略: 存储与推理解耦——AG-UI 推理端点不感知持久化，
#   前端每轮对话结束后覆写快照，恢复时整包灌回 turns + agent.messages。

from typing import List, Optional

from fastapi import Depends, HTTPException
from sqlmodel import Session, select

from forge_server.core.database import get_session
from forge_server.modules.ai.models import AIConversation
from forge_server.modules.ai.schemas import (
    AIConversationCreate,
    AIConversationDetail,
    AIConversationSummary,
    AIConversationUpdate,
)
from forge_server.modules.auth.deps import get_current_user
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.organization.models import User

# 历史下拉只取最近 N 条（护栏，全量列表暂无场景）
CONVERSATION_LIST_LIMIT = 20

# 开放模式: 个人态数据, 全路由 auth_only, 不挂权限码
router = guarded_router()


def _format_updated_at(row: AIConversation) -> Optional[str]:
    if row.updated_at is None:
        return None
    return row.updated_at.isoformat()


def _require_own_conversation(
    session: Session, conversation_id: str, user: User
) -> AIConversation:
    """按 id 取会话并校验归属；不存在或非本人一律 404（不暴露他人会话存在性）。"""
    row = session.get(AIConversation, conversation_id)
    if row is None or not row.is_active or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="会话不存在")
    return row


@router.get("/conversations", response_model=List[AIConversationSummary])
def list_conversations(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """当前用户最近会话列表（不带 messages，历史下拉用）"""
    rows = session.exec(
        select(AIConversation)
        .where(
            AIConversation.user_id == user.id,
            AIConversation.is_active == True,  # noqa: E712
        )
        .order_by(AIConversation.updated_at.desc())
        .limit(CONVERSATION_LIST_LIMIT)
    ).all()
    return [
        AIConversationSummary(
            id=row.id,
            title=row.title,
            project_id=row.project_id,
            updated_at=_format_updated_at(row),
        )
        for row in rows
    ]


@router.get("/conversations/{conversation_id}", response_model=AIConversationDetail)
def get_conversation(
    conversation_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """取单个会话完整快照（恢复续聊用）"""
    row = _require_own_conversation(session, conversation_id, user)
    return AIConversationDetail(
        id=row.id,
        title=row.title,
        project_id=row.project_id,
        updated_at=_format_updated_at(row),
        messages=row.messages,
    )


@router.post("/conversations", response_model=AIConversationDetail)
def create_conversation(
    payload: AIConversationCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """新建会话（首轮对话结束后前端调用）"""
    row = AIConversation(
        user_id=user.id,
        project_id=payload.project_id,
        title=payload.title,
        messages=payload.messages,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return AIConversationDetail(
        id=row.id,
        title=row.title,
        project_id=row.project_id,
        updated_at=_format_updated_at(row),
        messages=row.messages,
    )


@router.put("/conversations/{conversation_id}", response_model=AIConversationSummary)
def update_conversation(
    conversation_id: str,
    payload: AIConversationUpdate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """覆写会话快照（每轮对话结束后前端调用）"""
    row = _require_own_conversation(session, conversation_id, user)
    if payload.title is not None:
        row.title = payload.title
    if payload.messages is not None:
        row.messages = payload.messages
    session.add(row)
    session.commit()
    session.refresh(row)
    return AIConversationSummary(
        id=row.id,
        title=row.title,
        project_id=row.project_id,
        updated_at=_format_updated_at(row),
    )


@router.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """软删除会话"""
    row = _require_own_conversation(session, conversation_id, user)
    row.is_active = False
    session.add(row)
    session.commit()
    return {"deleted": conversation_id}
