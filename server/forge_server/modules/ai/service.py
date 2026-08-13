# Forge AI Module - Service
# AI 调用编排层：provider/config 选择、消息构造、委托 LiteLLM 适配器执行

import json
import os
from typing import Any, Dict, List, Optional

from sqlmodel import Session

from forge_server.modules.ai.exceptions import AIServiceError
from forge_server.modules.ai.litellm_adapter import (
    LLMCompletionRequest,
    LiteLLMAdapter,
)
from forge_server.modules.ai.model_resolver import ModelResolver
from forge_server.modules.ai.provider_registry import ProviderRegistry
from forge_server.modules.ai.schemas import AIAnalysisRequest
from forge_server.modules.ai.system_config_store import SystemConfigStore

_DEFAULT_LLM_PROMPT = "ping"


class AIService:
    """AI 服务编排层，统一对外暴露 analyze/test_provider。"""

    def __init__(self, session: Optional[Session] = None) -> None:
        self._session = session
        self._providers = ProviderRegistry(session)
        self._system_config = SystemConfigStore(session)
        self._model_resolver = ModelResolver()
        self._adapter = LiteLLMAdapter()

    @staticmethod
    def mask_api_key(api_key: Optional[str]) -> Optional[str]:
        """对 API Key 脱敏，仅保留前 4 位与后 4 位。"""
        if not api_key:
            return None
        if len(api_key) <= 8:
            return "*" * len(api_key)
        return f"{api_key[:4]}***{api_key[-4:]}"

    def get_providers_info(self) -> Dict[str, Any]:
        """返回已配置的 providers 列表与默认 provider。"""
        return self._providers.get_providers_info()

    def _build_messages(
        self,
        prompt: str,
        data: Optional[Any],
        system_prompt: Optional[str],
    ) -> List[Dict[str, str]]:
        """构造 system + user 消息列表；若有 data 则拼接到 user 内容。"""
        messages: List[Dict[str, str]] = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})

        user_content = prompt
        if data is not None:
            data_text = json.dumps(data, ensure_ascii=False, indent=2, default=str)
            user_content = f"{prompt}\n\nData:\n{data_text}"

        messages.append({"role": "user", "content": user_content})
        return messages

    def _apply_proxy(self, proxy_url: Optional[str]) -> None:
        """设置环境变量 HTTP(S)_PROXY，供 LiteLLM 请求使用。"""
        if proxy_url and proxy_url.strip().lower().startswith("http"):
            os.environ["HTTPS_PROXY"] = proxy_url
            os.environ["HTTP_PROXY"] = proxy_url

    async def analyze(self, request: AIAnalysisRequest) -> Dict[str, Any]:
        """执行一次 AI 分析：解析 provider/model、构造消息、调用适配器并返回结果。"""
        provider = self._providers.get_provider(request.provider)
        system_config = self._system_config.get()
        model = self._model_resolver.resolve_model(provider, request.model)
        system_prompt = request.system_prompt or system_config.default_system_prompt
        messages = self._build_messages(
            prompt=request.prompt,
            data=request.data,
            system_prompt=system_prompt,
        )

        self._apply_proxy(system_config.global_proxy_url)

        response = await self._adapter.complete(
            LLMCompletionRequest(
                provider=provider,
                model=model,
                messages=messages,
                temperature=request.temperature,
                top_p=request.top_p,
                max_tokens=request.max_tokens,
                timeout_s=system_config.request_timeout_s,
            )
        )
        return {
            "provider": provider.name,
            "model": model,
            "content": response.content,
            "usage": response.usage,
            "raw": response.raw,
        }

    async def chat(
        self,
        messages: List[Dict[str, str]],
        provider_name: Optional[str] = None,
        model: Optional[str] = None,
        temperature: Optional[float] = 0.7,
    ) -> Dict[str, Any]:
        """多轮对话：messages 原样透传适配器（不经 _build_messages 单轮拼装）。

        与 analyze 共用 provider 解析 / 模型解析 / 代理 / 超时配置，
        provider_name 缺省时由 ProviderRegistry 落到全局默认 provider。
        """
        provider = self._providers.get_provider(provider_name)
        system_config = self._system_config.get()
        resolved_model = self._model_resolver.resolve_model(provider, model)

        self._apply_proxy(system_config.global_proxy_url)

        response = await self._adapter.complete(
            LLMCompletionRequest(
                provider=provider,
                model=resolved_model,
                messages=messages,
                temperature=temperature,
                timeout_s=system_config.request_timeout_s,
            )
        )
        return {
            "provider": provider.name,
            "model": resolved_model,
            "content": response.content,
            "usage": response.usage,
        }

    async def test_provider(
        self,
        provider_name: str,
        test_prompt: Optional[str] = None,
    ) -> Dict[str, Any]:
        """测试指定 provider 连通性，默认发送 ping 提示。"""
        prompt = test_prompt or _DEFAULT_LLM_PROMPT
        req = AIAnalysisRequest(
            provider=provider_name,
            prompt=prompt,
            temperature=0,
            max_tokens=16,
            data=None,
            system_prompt="你是一个有用的 AI 助手。当被问及你自己时，请用中文回答：1) 你的模型名称和版本（如 Claude 3.5 Sonnet），2) 你的确切发布日期（如 2024-10-22），3) 你的开发者（如 Anthropic）。请保持简洁但信息丰富。",
         )
        return await self.analyze(req)
