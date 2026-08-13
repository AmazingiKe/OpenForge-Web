# 企业微信 Token 管理器 - 状态机实现

import logging
from datetime import datetime, timedelta
from typing import Optional
from sqlmodel import Session, select
from forge_server.core.config import config
from forge_server.modules.wechat.models import WeComToken, TokenStatus
from forge_server.modules.wechat.exceptions import TokenRefreshError
from forge_server.modules.wechat.constants import DEFAULT_TOKEN_EXPIRES_IN
import httpx
import uuid

logger = logging.getLogger("forge.wechat.token")


def generate_id() -> str:
    """生成唯一ID"""
    return str(uuid.uuid4())


class TokenManager:
    """
    企业微信Token管理器 - 状态机实现

    状态转换流程：
    ACTIVE → EXPIRING → REFRESHING → ACTIVE
                ↓            ↓
              EXPIRED     FAILED → ACTIVE (重试)
    """

    def __init__(self, session: Session):
        self.session = session
        self.corp_id = config.WECHAT_CORP_ID
        self.corp_secret = config.WECHAT_CORP_SECRET
        self.refresh_before_seconds = config.WECHAT_TOKEN_REFRESH_BEFORE

    async def get_valid_token(self) -> str:
        """
        获取有效的Access Token（核心方法）

        策略：
        1. 检查当前Token状态
        2. 如果EXPIRING或EXPIRED，触发刷新
        3. 返回有效Token
        """
        token_record = self._get_current_token()

        if token_record is None:
            # 首次获取
            logger.info("首次获取企业微信Token")
            return await self._fetch_and_save_token()

        # 状态机判断
        current_status = self._evaluate_status(token_record)

        if current_status == TokenStatus.ACTIVE:
            return token_record.access_token

        elif current_status == TokenStatus.EXPIRING:
            # 预刷新机制
            logger.info(f"Token即将过期，触发预刷新（剩余{self._time_until_expiry(token_record)}秒）")
            return await self._refresh_token(token_record)

        elif current_status in [TokenStatus.EXPIRED, TokenStatus.FAILED]:
            logger.warning(f"Token状态异常: {current_status}，强制刷新")
            return await self._refresh_token(token_record)

        else:
            # REFRESHING状态，等待刷新完成（简化处理：直接返回当前token）
            return token_record.access_token

    def _get_current_token(self) -> Optional[WeComToken]:
        """获取当前活跃Token记录"""
        statement = (
            select(WeComToken)
            .where(WeComToken.corp_id == self.corp_id)
            .where(WeComToken.is_active == True)
            .order_by(WeComToken.created_at.desc())
        )
        return self.session.exec(statement).first()

    def _evaluate_status(self, token: WeComToken) -> TokenStatus:
        """
        评估Token当前状态（状态机核心逻辑）

        判断逻辑：
        - 已过期 → EXPIRED
        - 剩余时间 < 预刷新时间 → EXPIRING
        - 其他 → 保持原状态
        """
        now = datetime.now()
        time_until_expiry = (token.expires_at - now).total_seconds()

        if time_until_expiry <= 0:
            return TokenStatus.EXPIRED
        elif time_until_expiry < self.refresh_before_seconds:
            return TokenStatus.EXPIRING
        else:
            return token.status

    def _time_until_expiry(self, token: WeComToken) -> int:
        """计算距离过期的剩余秒数"""
        return int((token.expires_at - datetime.now()).total_seconds())

    async def _refresh_token(self, old_token: WeComToken) -> str:
        """
        刷新Token（状态转换：ANY → REFRESHING → ACTIVE/FAILED）
        """
        # 更新状态为REFRESHING
        old_token.status = TokenStatus.REFRESHING
        self.session.add(old_token)
        self.session.commit()

        try:
            new_token = await self._fetch_and_save_token()
            logger.info(f"Token刷新成功，刷新次数: {old_token.refresh_count + 1}")

            # 旧Token置为inactive
            old_token.is_active = False
            self.session.add(old_token)
            self.session.commit()

            return new_token

        except Exception as e:
            # 刷新失败，更新状态
            old_token.status = TokenStatus.FAILED
            old_token.error_count += 1
            old_token.last_error = str(e)
            self.session.add(old_token)
            self.session.commit()

            logger.error(f"Token刷新失败: {e}")
            raise TokenRefreshError(f"无法刷新Token: {e}")

    async def _fetch_and_save_token(self) -> str:
        """
        从企业微信API获取新Token并保存
        """
        url = "https://qyapi.weixin.qq.com/cgi-bin/gettoken"
        params = {
            "corpid": self.corp_id,
            "corpsecret": self.corp_secret
        }

        async with httpx.AsyncClient() as client:
            response = await client.get(url, params=params, timeout=10.0)
            response.raise_for_status()
            data = response.json()

        if data.get("errcode") != 0:
            raise TokenRefreshError(f"获取Token失败: {data.get('errmsg')}")

        access_token = data["access_token"]
        expires_in = data.get("expires_in", DEFAULT_TOKEN_EXPIRES_IN)

        # 保存到数据库
        token_record = WeComToken(
            id=generate_id(),
            access_token=access_token,
            status=TokenStatus.ACTIVE,
            expires_at=datetime.now() + timedelta(seconds=expires_in),
            refreshed_at=datetime.now(),
            refresh_count=0,
            corp_id=self.corp_id,
            is_active=True
        )

        self.session.add(token_record)
        self.session.commit()
        self.session.refresh(token_record)

        return access_token
