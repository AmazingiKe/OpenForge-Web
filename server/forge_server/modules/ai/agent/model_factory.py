# Forge AI Module - Agent Model Factory
# 职责: 把 DB 里的 AIProviderConfig（ProviderRegistry 解析产物）动态构造成 Pydantic-AI Model。
# 场景: AG-UI Agent 端点按请求构造模型（spike 验证点①：DB 动态凭证注入）。
# 可替换性: 协议映射集中于此；新增协议只改本文件。

from typing import Optional

from sqlmodel import Session, select

from forge_server.modules.ai.provider_registry import ProviderConfig, ProviderRegistry
from forge_server.modules.system.models import SystemPreference
from forge_server.modules.system.pref_keys import AI_DEFAULT_PROVIDER

# 与 modules/ai/models.py ProtocolType 对齐的协议归类
_OPENAI_LIKE_PROTOCOLS = {"openai", "openai-compatible"}
_ANTHROPIC_PROTOCOLS = {"anthropic", "anthropic messages (native)"}


def read_default_provider_pref(session: Session) -> Optional[str]:
    """读全局默认 provider 偏好（system_preferences ai.defaultProvider）。

    未设置 / value 非法时返回 None，由 ProviderRegistry 落到 is_default 兜底。
    """
    row = session.exec(
        select(SystemPreference).where(SystemPreference.key == AI_DEFAULT_PROVIDER)
    ).first()
    if row is None:
        return None
    value = row.value
    if not isinstance(value, dict):
        return None
    provider = value.get("provider")
    if isinstance(provider, str) and provider.strip():
        return provider
    return None


def build_agent_model(session: Session, provider_name: Optional[str] = None):
    """按 provider 名构造 Pydantic-AI Model；缺省走全局默认 provider。

    仅支持 OpenAI 系与 Anthropic 系协议（覆盖当前生产配置）；
    其余协议明确抛错，不做静默兜底。
    """
    registry = ProviderRegistry(session)
    provider: ProviderConfig = registry.get_provider(provider_name)
    protocol = (provider.protocol or "").strip().lower()

    if protocol in _OPENAI_LIKE_PROTOCOLS:
        from pydantic_ai.models.openai import OpenAIChatModel
        from pydantic_ai.providers.openai import OpenAIProvider

        return OpenAIChatModel(
            provider.default_model,
            provider=OpenAIProvider(
                base_url=provider.api_base,
                api_key=provider.api_key,
            ),
        )

    if protocol in _ANTHROPIC_PROTOCOLS:
        from pydantic_ai.models.anthropic import AnthropicModel
        from pydantic_ai.providers.anthropic import AnthropicProvider

        return AnthropicModel(
            provider.default_model,
            provider=AnthropicProvider(api_key=provider.api_key),
        )

    raise ValueError(
        f"Agent 暂不支持协议 '{provider.protocol}'（provider: {provider.name}）。"
        "当前支持: OpenAI / OpenAI-Compatible / Anthropic。"
    )
