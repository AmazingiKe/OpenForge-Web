# 企业微信 - 数据同步服务

import logging
import uuid
from typing import Optional
from datetime import datetime
from sqlmodel import Session, select
from sqlalchemy import text
from forge_server.core.config import config
from forge_server.modules.organization.models import User
from forge_server.modules.wechat.models import (
    ExternalIdentityLink,
    IdentityProvider,
    LinkStatus,
)

logger = logging.getLogger("forge.wechat.sync")


class SyncService:
    """
    企业微信数据同步服务

    功能：
    - 数据映射和转换
    - 错误处理和日志记录
    """

    def __init__(self, session: Session):
        self.session = session
        self._backfill_legacy_wecom_links()

    def _backfill_legacy_wecom_links(self) -> None:
        """
        将历史 users.wecom_userid 回填到 external_identity_link。

        兼容旧库：若 users.wecom_userid 列不存在则自动跳过。
        """
        try:
            rows = self.session.execute(
                text(
                    """
                    SELECT id, wecom_userid
                    FROM users
                    WHERE wecom_userid IS NOT NULL
                      AND wecom_userid <> ''
                    """
                )
            ).all()
        except Exception:
            # 旧列不存在或数据库权限不支持时跳过，不影响主流程。
            self.session.rollback()
            return

        created_count = 0
        for user_id, wecom_userid in rows:
            if not user_id or not wecom_userid:
                continue
            if self._ensure_active_wecom_link(str(user_id), str(wecom_userid)):
                created_count += 1

        if created_count:
            logger.info("已回填 %s 条 legacy wecom_userid 映射到 link 表", created_count)

    def _ensure_active_wecom_link(self, internal_user_id: str, external_user_id: str) -> bool:
        """
        确保 external_identity_link 中存在激活态 wecom 映射。

        Returns:
            bool: 是否新建了 link 记录
        """
        statement = select(ExternalIdentityLink).where(
            ExternalIdentityLink.provider == IdentityProvider.WECOM,
            ExternalIdentityLink.provider_tenant_id == config.WECHAT_CORP_ID,
            ExternalIdentityLink.external_user_id == external_user_id,
        )
        existing = self.session.exec(statement).first()
        if existing:
            changed = False
            if existing.internal_user_id != internal_user_id:
                existing.internal_user_id = internal_user_id
                changed = True
            if existing.status != LinkStatus.ACTIVE:
                existing.status = LinkStatus.ACTIVE
                existing.unlinked_at = None
                changed = True
            if changed:
                existing.linked_at = datetime.now()
                self.session.add(existing)
                self.session.commit()
            return False

        link = ExternalIdentityLink(
            id=str(uuid.uuid4()),
            internal_user_id=internal_user_id,
            provider=IdentityProvider.WECOM,
            provider_tenant_id=config.WECHAT_CORP_ID,
            external_user_id=external_user_id,
            status=LinkStatus.ACTIVE,
            linked_at=datetime.now(),
            created_at=datetime.now(),
            updated_at=datetime.now(),
        )
        self.session.add(link)
        self.session.commit()
        return True

    def _map_wechat_user_to_system_user(self, wechat_userid: str) -> Optional[str]:
        """
        将企业微信用户ID映射到系统用户ID

        优先级：
        1) external_identity_link（主链路）
        2) users.wecom_userid（历史兼容并自动回填 link）
        3) users.id == wechat_userid（兜底兼容）
        """
        if not wechat_userid:
            return None

        # 1) 主链路：先查 link 表
        statement = select(ExternalIdentityLink).where(
            ExternalIdentityLink.provider == IdentityProvider.WECOM,
            ExternalIdentityLink.provider_tenant_id == config.WECHAT_CORP_ID,
            ExternalIdentityLink.external_user_id == wechat_userid,
            ExternalIdentityLink.status == LinkStatus.ACTIVE,
        )
        active_link = self.session.exec(statement).first()
        if active_link:
            return active_link.internal_user_id

        # 2) 历史列兜底：如果存在 users.wecom_userid 列则优先迁移它
        try:
            legacy_user_id = self.session.execute(
                text(
                    """
                    SELECT id
                    FROM users
                    WHERE wecom_userid = :wechat_userid
                    LIMIT 1
                    """
                ),
                {"wechat_userid": wechat_userid},
            ).scalar()
            if legacy_user_id:
                legacy_user_id = str(legacy_user_id)
                self._ensure_active_wecom_link(legacy_user_id, wechat_userid)
                return legacy_user_id
        except Exception:
            # users.wecom_userid 不存在时静默跳过
            self.session.rollback()

        # 3) 兜底：保持兼容（系统用户 id 与企业微信 userid 同值）
        user_exists = self.session.exec(
            select(User.id).where(User.id == wechat_userid)
        ).first()
        if user_exists:
            user_id = str(user_exists)
            self._ensure_active_wecom_link(user_id, wechat_userid)
            return user_id

        return None
