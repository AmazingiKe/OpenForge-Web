# 企业微信 - 重试策略实现

import asyncio
import logging
from typing import Callable, Any, List, Type
from forge_server.modules.wechat.exceptions import WeChatAPIError, RateLimitError

logger = logging.getLogger("forge.wechat.retry")


class RetryStrategy:
    """
    重试策略实现

    支持：
    - 指数退避
    - 可配置重试次数
    - 针对特定异常重试
    """

    def __init__(
        self,
        max_retries: int = 3,
        base_delay: float = 1.0,
        max_delay: float = 60.0,
        retryable_exceptions: List[Type[Exception]] = None
    ):
        self.max_retries = max_retries
        self.base_delay = base_delay
        self.max_delay = max_delay
        self.retryable_exceptions = retryable_exceptions or [
            WeChatAPIError,
            RateLimitError,
            asyncio.TimeoutError
        ]

    async def execute(self, func: Callable, *args, **kwargs) -> Any:
        """
        执行函数，失败时自动重试
        """
        last_exception = None

        for attempt in range(self.max_retries + 1):
            try:
                return await func(*args, **kwargs)

            except Exception as e:
                last_exception = e

                # 判断是否可重试
                if not self._is_retryable(e):
                    logger.error(f"遇到不可重试异常: {type(e).__name__}")
                    raise

                # 最后一次尝试不再重试
                if attempt == self.max_retries:
                    logger.error(f"重试{self.max_retries}次后仍失败")
                    raise

                # 计算延迟时间（指数退避）
                delay = min(self.base_delay * (2 ** attempt), self.max_delay)
                logger.warning(
                    f"请求失败，{delay}秒后重试（第{attempt + 1}次）: {e}"
                )
                await asyncio.sleep(delay)

        raise last_exception

    def _is_retryable(self, exception: Exception) -> bool:
        """判断异常是否可重试"""
        for exc_type in self.retryable_exceptions:
            if isinstance(exception, exc_type):
                # 特殊处理：Token失效不重试（交给TokenManager处理）
                if isinstance(exception, WeChatAPIError):
                    if exception.errcode in [40014, 42001]:  # Token相关错误
                        return False
                return True
        return False
