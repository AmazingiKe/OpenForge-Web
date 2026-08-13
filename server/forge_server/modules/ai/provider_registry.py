from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

from sqlmodel import Session, select

from forge_server.modules.ai.models import AIProviderConfig


def _normalize_tags(raw_tags) -> Optional[List[str]]:
    """将 DB 中的标签字段统一转为字符串列表。"""
    if raw_tags is None:
        return None
    if isinstance(raw_tags, list):
        tags = [str(tag).strip() for tag in raw_tags if str(tag).strip()]
        return tags or None
    if isinstance(raw_tags, str):
        tags = [tag.strip() for tag in raw_tags.split(",") if tag.strip()]
        return tags or None
    return None


@dataclass(frozen=True)
class ProviderConfig:
    """单个 AI Provider 的配置（名称、协议、默认模型、API 等）。"""

    name: str
    protocol: str
    default_model: str
    api_key: Optional[str]
    api_base: Optional[str] = None
    code: Optional[str] = None
    tag: Optional[List[str]] = None
    source: str = "db"  # 来源：db 表示来自数据库


class ProviderRegistry:
    """从数据库加载并解析 AI provider 配置，提供按名称查询与列表。"""

    def __init__(self, session: Optional[Session] = None) -> None:
        self._session = session
        self._providers, self._default_provider = self._load_providers()

    def _load_providers_from_db(
        self,
    ) -> Tuple[Dict[str, ProviderConfig], Optional[str]]:
        """从数据库加载已启用的 provider 配置及默认 provider 名。"""
        providers: Dict[str, ProviderConfig] = {}
        default_provider_name: Optional[str] = None
        if self._session is None:
            return providers, default_provider_name

        rows = list(
            self._session.exec(
                select(AIProviderConfig)
                .where(AIProviderConfig.is_active == True)  # noqa: E712
                .order_by(
                    AIProviderConfig.sort_order.asc(),
                    AIProviderConfig.created_at.asc(),
                )
            ).all()
        )
        for row in rows:
            if not row.default_model:
                continue
            provider_name = row.name.lower()
            providers[provider_name] = ProviderConfig(
                name=provider_name,
                protocol=row.protocol.value,
                default_model=row.default_model,
                api_key=row.api_key,
                api_base=row.api_base.rstrip("/") if row.api_base else None,
                code=row.code,
                tag=_normalize_tags(row.tag),
                source="db",
            )
            if row.is_default and default_provider_name is None:
                default_provider_name = provider_name
        return providers, default_provider_name

    def _load_providers(self) -> Tuple[Dict[str, ProviderConfig], str]:
        """加载 provider 字典并解析默认 provider。"""
        providers, default_provider = self._load_providers_from_db()
        resolved_default = (
            default_provider
            if default_provider
            else (next(iter(providers.keys()), "") if providers else "")
        )
        if resolved_default and resolved_default not in providers:
            resolved_default = next(iter(providers.keys()), "")
        return providers, resolved_default

    def get_provider(self, provider_name: Optional[str]) -> ProviderConfig:
        """按名称获取 provider 配置；未配置时抛出 ValueError。"""
        name = (provider_name or self._default_provider).lower()
        provider = self._providers.get(name)
        if not provider:
            available = ", ".join(self._providers.keys()) or "无"
            if available == "无":
                raise ValueError(
                    "AI provider 未配置。请在设置 → 大模型配置中添加并启用至少一个 provider。"
                )
            raise ValueError(
                f"AI provider '{name}' 未配置。请在设置 → 大模型配置中添加该 provider。"
                f" 当前已配置: {available}"
            )
        return provider

    def list_providers(self) -> List[str]:
        """返回已配置的 provider 名称列表。"""
        return list(self._providers.keys())

    def get_providers_info(self) -> Dict[str, str | List[str]]:
        """返回 providers 列表与默认 provider，供 GET /ai/providers 使用。"""
        return {
            "providers": list(self._providers.keys()),
            "default_provider": self._default_provider,
        }
