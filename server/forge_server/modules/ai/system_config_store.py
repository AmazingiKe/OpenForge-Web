from dataclasses import dataclass
from typing import Optional

from sqlmodel import Session

from forge_server.modules.ai.models import AISYSTEM_CONFIG_ID, AISystemConfig


# 默认系统提示词（DB 无配置时使用）
DEFAULT_SYSTEM_PROMPT = (
    "You are a data analysis assistant. Provide concise, structured insights."
)
DEFAULT_REQUEST_TIMEOUT_S = 60
UNSET = object()


@dataclass(frozen=True)
class SystemConfig:
    """AI 全局配置：默认系统提示词、全局代理、请求超时。"""
    default_system_prompt: str = DEFAULT_SYSTEM_PROMPT
    global_proxy_url: Optional[str] = None
    request_timeout_s: int = DEFAULT_REQUEST_TIMEOUT_S


class SystemConfigStore:
    """从单例表 ai_system_config 读取与更新 AI 全局配置。"""

    def __init__(self, session: Optional[Session] = None) -> None:
        self._session = session

    def get(self) -> SystemConfig:
        """获取当前全局配置；无 session 或无行时返回默认值。"""
        if self._session is None:
            return SystemConfig()

        row = self._session.get(AISystemConfig, AISYSTEM_CONFIG_ID)
        if not row:
            return SystemConfig()

        return SystemConfig(
            default_system_prompt=row.default_system_prompt or DEFAULT_SYSTEM_PROMPT,
            global_proxy_url=row.global_proxy_url or None,
            request_timeout_s=row.request_timeout_s or DEFAULT_REQUEST_TIMEOUT_S,
        )

    def get_or_create(self) -> AISystemConfig:
        """获取单例行，若不存在则插入默认行后返回。"""
        if self._session is None:
            raise ValueError("SystemConfigStore 需要数据库 session")

        row = self._session.get(AISystemConfig, AISYSTEM_CONFIG_ID)
        if row:
            return row

        row = AISystemConfig(
            id=AISYSTEM_CONFIG_ID,
            default_system_prompt=DEFAULT_SYSTEM_PROMPT,
            global_proxy_url=None,
            request_timeout_s=DEFAULT_REQUEST_TIMEOUT_S,
        )
        self._session.add(row)
        self._session.commit()
        self._session.refresh(row)
        return row

    def update(
        self,
        *,
        default_system_prompt=UNSET,
        global_proxy_url=UNSET,
        request_timeout_s=UNSET,
    ) -> AISystemConfig:
        """更新全局配置（仅更新传入的非 UNSET 字段）。"""
        row = self.get_or_create()
        if default_system_prompt is not UNSET:
            row.default_system_prompt = default_system_prompt
        if global_proxy_url is not UNSET:
            row.global_proxy_url = global_proxy_url
        if request_timeout_s is not UNSET:
            row.request_timeout_s = request_timeout_s
        self._session.add(row)
        self._session.commit()
        self._session.refresh(row)
        return row
