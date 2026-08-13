from dataclasses import dataclass
from typing import Any, Dict, List, Optional

from litellm import acompletion

from forge_core.logger import logger
from forge_server.modules.ai.exceptions import AIServiceError
from forge_server.modules.ai.model_resolver import ModelResolver
from forge_server.modules.ai.provider_registry import ProviderConfig


def _simplify_error(error_str: str) -> str:
    """将异常信息转为简短中文描述，便于返回给前端。"""
    error_str = error_str.lower()

    if (
        "authentication" in error_str
        or "unauthorized" in error_str
        or "401" in error_str
    ):
        return "API Key 无效或已过期，请检查配置"
    if "403" in error_str or "forbidden" in error_str:
        return "无访问权限，请检查 API Key 权限"
    if "404" in error_str or "not found" in error_str:
        return "资源不存在，请检查 API 地址和模型名称"
    if "429" in error_str or "rate limit" in error_str or "quota" in error_str:
        return "请求频率超限或配额不足，请稍后重试"
    if "timeout" in error_str:
        return "请求超时，请检查网络或稍后重试"
    if "connection" in error_str:
        return "连接失败，请检查 API 地址是否正确"
    if "model" in error_str and (
        "not found" in error_str or "not supported" in error_str
    ):
        return "模型不存在或无调用权限，请检查模型名称"

    return error_str[:100] if len(error_str) > 100 else error_str


@dataclass(frozen=True)
class LLMCompletionRequest:
    """LiteLLM 补全请求：provider 配置、模型、消息及可选参数。"""
    provider: ProviderConfig
    model: str
    messages: List[Dict[str, str]]
    temperature: Optional[float] = None
    top_p: Optional[float] = None
    max_tokens: Optional[int] = None
    timeout_s: Optional[int] = None


@dataclass(frozen=True)
class LLMCompletionResponse:
    """LiteLLM 补全响应：正文、用量与原始响应。"""
    content: str
    usage: Optional[Dict[str, Any]]
    raw: Optional[Dict[str, Any]]


class LiteLLMAdapter:
    """通过 LiteLLM 执行聊天补全，并统一封装请求/响应与错误。"""

    @staticmethod
    def _build_kwargs(request: LLMCompletionRequest) -> Dict[str, Any]:
        """根据请求构造 LiteLLM acompletion 所需参数字典。"""
        kwargs: Dict[str, Any] = {
            "model": request.model,
            "messages": request.messages,
            "api_key": request.provider.api_key,
        }
        if request.provider.api_base:
            kwargs["api_base"] = request.provider.api_base.rstrip("/")
            # 自定义端点时，按用户选择的协议告知 LiteLLM 使用对应 client
            kwargs["custom_llm_provider"] = ModelResolver.protocol_to_provider_name(
                request.provider.protocol
            )
        if request.temperature is not None:
            kwargs["temperature"] = request.temperature
        if request.top_p is not None:
            kwargs["top_p"] = request.top_p
        if request.max_tokens is not None:
            kwargs["max_tokens"] = request.max_tokens
        if request.timeout_s is not None:
            kwargs["timeout"] = request.timeout_s
        return kwargs

    async def complete(self, request: LLMCompletionRequest) -> LLMCompletionResponse:
        """发起一次 completion 调用，返回正文与用量；失败时抛出 AIServiceError。"""
        kwargs = self._build_kwargs(request)
        try:
            response = await acompletion(**kwargs)
        except Exception as exc:
            error_msg = _simplify_error(str(exc))
            logger.error(
                "AI provider request failed: %s - %s",
                request.provider.name,
                error_msg,
            )
            raise AIServiceError(error_msg, "REQUEST_FAILED") from exc

        content = ""
        usage = None
        raw = None
        if response and response.choices:
            msg = response.choices[0].message
            if msg and msg.content:
                content = msg.content
            usage = (
                response.usage.model_dump()
                if getattr(response, "usage", None)
                else None
            )
            raw = response.model_dump() if hasattr(response, "model_dump") else None

        return LLMCompletionResponse(content=content, usage=usage, raw=raw)
