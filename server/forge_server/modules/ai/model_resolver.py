from forge_server.modules.ai.provider_registry import ProviderConfig


# 协议显示名 -> LiteLLM 使用的 provider 前缀
PROTOCOL_PROVIDER_MAP = {
    "openai": "openai",
    "openai-compatible": "openai",
    "anthropic": "anthropic",
    "anthropic messages (native)": "anthropic",
    "amazon-bedrock": "bedrock",
    "google": "gemini",
}


class ModelResolver:
    """将数据库中的协议/模型配置解析为 LiteLLM 所需的 model 名称（如 openai/gpt-4o-mini）。"""

    @staticmethod
    def protocol_to_provider_name(protocol: str) -> str:
        """将协议名映射为 LiteLLM provider 前缀。"""
        protocol_key = (protocol or "").strip().lower()
        if not protocol_key:
            return "openai"
        return PROTOCOL_PROVIDER_MAP.get(protocol_key, protocol_key)

    def build_default_model(self, provider: ProviderConfig) -> str:
        """根据 provider 的协议与默认模型拼出 LiteLLM model 字符串。"""
        default_model = (provider.default_model or "").strip()
        if "/" in default_model:
            return default_model
        provider_name = self.protocol_to_provider_name(provider.protocol)
        return f"{provider_name}/{default_model}"

    def resolve_model(self, provider: ProviderConfig, requested_model: str | None) -> str:
        """解析最终使用的 model：无请求时用默认，有请求时按前缀拼接或直接使用。"""
        base_model = self.build_default_model(provider)
        if not requested_model:
            return base_model

        requested_model = requested_model.strip()
        if "/" in requested_model:
            return requested_model

        prefix = base_model.split("/")[0] if "/" in base_model else self.protocol_to_provider_name(
            provider.protocol
        )
        return f"{prefix}/{requested_model}"
