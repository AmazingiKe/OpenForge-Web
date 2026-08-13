# 企业微信 API 客户端抽象基类

from abc import ABC, abstractmethod
from typing import Dict, Any, Optional
import httpx
import logging
from forge_server.modules.wechat.core.retry_strategy import RetryStrategy
from forge_server.modules.wechat.core.rate_limiter import RateLimiter
from forge_server.modules.wechat.exceptions import WeChatAPIError
from forge_server.modules.wechat.constants import WECHAT_API_BASE_URL, ERRCODE_SUCCESS

logger = logging.getLogger("forge.wechat.client")


class BaseAPIClient(ABC):
    """
    企业微信API客户端抽象基类

    提供：
    - 统一的HTTP请求封装
    - 自动Token注入
    - 错误处理
    - 重试机制
    - 速率限制
    """

    BASE_URL = WECHAT_API_BASE_URL

    def __init__(
        self,
        token_manager,
        retry_strategy: Optional[RetryStrategy] = None,
        rate_limiter: Optional[RateLimiter] = None
    ):
        self.token_manager = token_manager
        self.retry_strategy = retry_strategy or RetryStrategy()
        self.rate_limiter = rate_limiter or RateLimiter()

    async def _request(
        self,
        method: str,
        endpoint: str,
        params: Optional[Dict] = None,
        json: Optional[Dict] = None,
        **kwargs
    ) -> Dict[str, Any]:
        """
        统一HTTP请求方法（带重试和限流）
        """
        # 限流检查
        await self.rate_limiter.acquire()

        # 获取有效Token
        access_token = await self.token_manager.get_valid_token()

        # 构建URL
        url = f"{self.BASE_URL}/{endpoint}"
        params = params or {}
        params["access_token"] = access_token

        # 执行请求（带重试）
        async def _do_request():
            async with httpx.AsyncClient() as client:
                response = await client.request(
                    method=method,
                    url=url,
                    params=params,
                    json=json,
                    timeout=30.0,
                    **kwargs
                )
                response.raise_for_status()
                return response.json()

        try:
            result = await self.retry_strategy.execute(_do_request)

            # 检查企业微信API错误码
            if result.get("errcode", ERRCODE_SUCCESS) != ERRCODE_SUCCESS:
                raise WeChatAPIError(
                    errcode=result.get("errcode"),
                    errmsg=result.get("errmsg", "未知错误")
                )

            return result

        except Exception as e:
            logger.error(f"API请求失败: {method} {endpoint} - {e}")
            raise

    async def get(self, endpoint: str, params: Optional[Dict] = None) -> Dict:
        """GET请求"""
        return await self._request("GET", endpoint, params=params)

    async def post(self, endpoint: str, json: Optional[Dict] = None) -> Dict:
        """POST请求"""
        return await self._request("POST", endpoint, json=json)

    @abstractmethod
    def get_api_name(self) -> str:
        """返回API名称（用于日志）"""
        pass
