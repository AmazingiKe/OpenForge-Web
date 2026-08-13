import logging
import requests
import uuid
from datetime import datetime, timedelta
from typing import Dict, Optional
from sqlmodel import Session, select
from ..core.database import engine
from ..core.models import WeComToken, TokenStatus, SecretKey
from ..core.config import settings

logger = logging.getLogger("wecom_service.services.token_manager")

class TokenManager:
    def __init__(self):
        self.corp_id = settings.WECOM_CORP_ID
        # Map: 简短标识 -> SecretKey 枚举
        self.type_map: Dict[str, SecretKey] = {
            "agent": SecretKey.WECHAT_AGENT_SECRET,
            "address_book": SecretKey.WECHAT_ADDRESS_BOOK_SECRET
        }
        # Map: SecretKey 枚举 -> 实际 Secret 值
        self.secrets: Dict[SecretKey, str] = {
            SecretKey.WECHAT_AGENT_SECRET: settings.WECOM_CORP_SECRET,
            SecretKey.WECHAT_ADDRESS_BOOK_SECRET: settings.WECOM_ADDRESS_BOOK_SECRET
        }
        
    def fetch_and_update_token(self, secret_type: str = "agent"):
        """
        [职责] 刷新 AccessToken
        [场景] 定时任务触发或 Token 失效时手动触发
        [流程] 调微信 API -> 算过期时间 -> 存数据库
        """
        # 转换为 SecretKey 枚举 (兼容字符串输入)
        sk = self._to_secret_key(secret_type)
        secret = self.secrets.get(sk)
        if not self.corp_id or not secret:
            logger.error(f"错误: 缺少 WECHAT_CORP_ID 或 Secret 配置 (类型: {secret_type})")
            return

        logger.info(f"开始刷新企业微信 Access Token (类型: {secret_type})...")

        try:
            # 1. 调用企业微信 API
            url = f"https://qyapi.weixin.qq.com/cgi-bin/gettoken"
            params = {
                "corpid": self.corp_id,
                "corpsecret": secret
            }

            response = requests.get(url, params=params, timeout=10)
            data = response.json()

            if data.get("errcode") != 0:
                error_msg = f"微信 API 错误: {data.get('errmsg')} (代码: {data.get('errcode')})"
                logger.error(error_msg)
                self._record_error(error_msg, sk)
                return

            access_token = data.get("access_token")
            expires_in = data.get("expires_in", 7200)

            # 2. 计算过期时间 (提前 5 分钟视为过期，以保安全)
            expires_at = datetime.now() + timedelta(seconds=expires_in)

            # 3. 更新数据库
            self._save_token(access_token, expires_at, sk)
            logger.info(f"Token 刷新成功. 类型: {secret_type}, 过期时间: {expires_at}")

        except Exception as e:
            logger.error(f"Token 刷新失败: {e}", exc_info=True)
            self._record_error(str(e), sk)

    def _to_secret_key(self, secret_type) -> SecretKey:
        """[内部] 统一转换为 SecretKey 枚举"""
        if isinstance(secret_type, SecretKey):
            return secret_type
        if isinstance(secret_type, str):
            sk = self.type_map.get(secret_type)
            if sk:
                return sk
            # 尝试直接用枚举值匹配 (向后兼容)
            try:
                return SecretKey(secret_type)
            except ValueError:
                pass
        raise ValueError(f"无效的 secret_type: {secret_type}")

    def _save_token(self, access_token: str, expires_at: datetime, secret_type: SecretKey):
        with Session(engine) as session:
            # 1. 将所有旧的活跃 Token 标记为 EXPIRED (按类型)
            statement = select(WeComToken).where(
                WeComToken.corp_id == self.corp_id,
                WeComToken.secret_type == secret_type,
                WeComToken.status == TokenStatus.ACTIVE
            )
            old_tokens = session.exec(statement).all()
            for token in old_tokens:
                token.status = TokenStatus.EXPIRED
                token.updated_at = datetime.now()
                session.add(token)
            
            # 2. 创建新 Token 记录
            # 使用 UUID4 生成新 ID
            new_id = f"token_{self.corp_id}_{secret_type.value}_{uuid.uuid4()}"
            
            new_token = WeComToken(
                id=new_id,
                access_token=access_token,
                expires_at=expires_at,
                corp_id=self.corp_id,
                secret_type=secret_type,
                status=TokenStatus.ACTIVE,
                refresh_count=1,
                created_at=datetime.now(),
                updated_at=datetime.now(),
                refreshed_at=datetime.now()
            )
            session.add(new_token)
            
            session.commit()
            
    def check_and_refresh_token(self):
        """
        [职责] 检查所有类型的 Token 状态
        [场景] 服务启动时调用
        """
        for sk in self.secrets.keys():
            self._check_and_refresh_single_token(sk)

    def _check_and_refresh_single_token(self, secret_type):
        """[内部] 检查单个类型的 Token"""
        sk = self._to_secret_key(secret_type)
        try:
            with Session(engine) as session:
                # 查找最新且活跃的 Token
                statement = select(WeComToken).where(
                    WeComToken.corp_id == self.corp_id,
                    WeComToken.secret_type == sk,
                    WeComToken.status == TokenStatus.ACTIVE
                ).order_by(WeComToken.created_at.desc())

                token_record = session.exec(statement).first()

                # 如果 Token 存在且有效期超过 10 分钟，则跳过刷新
                if token_record and token_record.expires_at > datetime.now() + timedelta(minutes=10):
                    logger.info(f"当前 Token ({sk.value}) 依然有效 (过期时间: {token_record.expires_at})，跳过启动刷新。")
                    return

                logger.info(f"Token ({sk.value}) 不存在或即将过期，执行刷新...")
                self.fetch_and_update_token(sk.value)

        except Exception as e:
            logger.error(f"检查 Token ({sk.value}) 状态失败: {e}")
            # 如果检查出错，为了保险起见，尝试刷新
            self.fetch_and_update_token(sk.value)

    def get_token(self, secret_type = "agent") -> str:
        """
        [职责] 获取当前有效 Token (供代理接口使用)
        [策略] 优先读库(找最新的ACTIVE)，过期则自动刷新
        [兼容] 支持 "agent"/"address_book" 字符串 或 SecretKey 枚举
        """
        sk = self._to_secret_key(secret_type)

        # 1. 尝试从数据库获取 (预留5分钟缓冲期)
        try:
            with Session(engine) as session:
                # 查找最新且活跃的 Token
                statement = select(WeComToken).where(
                    WeComToken.corp_id == self.corp_id,
                    WeComToken.secret_type == sk,
                    WeComToken.status == TokenStatus.ACTIVE
                ).order_by(WeComToken.created_at.desc())

                token_record = session.exec(statement).first()

                if token_record and token_record.expires_at > datetime.now() + timedelta(minutes=5):
                    return token_record.access_token
        except Exception as e:
            logger.error(f"读取数据库失败: {e}")

        # 2. 如果数据库没数据或已过期，强制刷新
        # 从 type_map 反向查找简短标识用于日志
        type_str = next((k for k, v in self.type_map.items() if v == sk), sk.value)
        logger.info(f"Token ({type_str}) 缺失或已过期，正在强制刷新...")
        self.fetch_and_update_token(type_str)

        # 3. 再次获取
        with Session(engine) as session:
            statement = select(WeComToken).where(
                WeComToken.corp_id == self.corp_id,
                WeComToken.secret_type == sk,
                WeComToken.status == TokenStatus.ACTIVE
            ).order_by(WeComToken.created_at.desc())

            token_record = session.exec(statement).first()
            return token_record.access_token if token_record else ""

    def _record_error(self, error_msg: str, secret_type = SecretKey.WECHAT_AGENT_SECRET):
        """记录错误信息到数据库（创建一条失败记录）"""
        sk = self._to_secret_key(secret_type)
        try:
            with Session(engine) as session:
                new_id = f"token_{self.corp_id}_{sk.value}_{uuid.uuid4()}"

                error_token = WeComToken(
                    id=new_id,
                    access_token="",
                    expires_at=datetime.now(),
                    corp_id=self.corp_id,
                    secret_type=sk,
                    status=TokenStatus.FAILED,
                    last_error=error_msg,
                    error_count=1,
                    created_at=datetime.now(),
                    updated_at=datetime.now(),
                    refreshed_at=datetime.now()
                )
                session.add(error_token)
                session.commit()
        except Exception as e:
            logger.error(f"记录错误日志到数据库失败: {e}")

manager = TokenManager()
