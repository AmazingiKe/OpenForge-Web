# 企业微信 - Token Repository（数据访问层）

from typing import Optional
from sqlmodel import Session, select
from forge_server.modules.wechat.models import WeComToken, TokenStatus


class TokenRepository:
    """Token数据访问层"""

    def __init__(self, session: Session):
        self.session = session

    def get_active_token(self, corp_id: str) -> Optional[WeComToken]:
        """获取当前活跃的Token"""
        statement = (
            select(WeComToken)
            .where(WeComToken.corp_id == corp_id)
            .where(WeComToken.is_active == True)
            .order_by(WeComToken.created_at.desc())
        )
        return self.session.exec(statement).first()

    def create_token(self, token: WeComToken) -> WeComToken:
        """创建新Token记录"""
        self.session.add(token)
        self.session.commit()
        self.session.refresh(token)
        return token

    def update_token(self, token: WeComToken) -> WeComToken:
        """更新Token记录"""
        self.session.add(token)
        self.session.commit()
        self.session.refresh(token)
        return token

    def deactivate_token(self, token_id: str) -> bool:
        """将Token标记为inactive"""
        token = self.session.get(WeComToken, token_id)
        if token:
            token.is_active = False
            self.session.add(token)
            self.session.commit()
            return True
        return False
