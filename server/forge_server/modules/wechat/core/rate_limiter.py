# 企业微信 - 速率限制器

import asyncio
import time
from collections import deque
from forge_server.modules.wechat.constants import RATE_LIMIT_PER_SECOND, RATE_LIMIT_PER_MINUTE


class RateLimiter:
    """
    速率限制器（令牌桶算法）

    企业微信API限制：
    - 每秒最多20次请求
    - 每分钟最多1500次请求
    """

    def __init__(
        self,
        rate_per_second: int = RATE_LIMIT_PER_SECOND,
        rate_per_minute: int = RATE_LIMIT_PER_MINUTE
    ):
        self.rate_per_second = rate_per_second
        self.rate_per_minute = rate_per_minute

        self.second_window = deque()
        self.minute_window = deque()
        self.lock = asyncio.Lock()

    async def acquire(self):
        """
        获取请求许可（阻塞直到允许）
        """
        async with self.lock:
            now = time.time()

            # 清理过期记录
            self._clean_window(self.second_window, now, 1.0)
            self._clean_window(self.minute_window, now, 60.0)

            # 检查是否超出限制
            while (
                len(self.second_window) >= self.rate_per_second or
                len(self.minute_window) >= self.rate_per_minute
            ):
                # 等待最早请求过期
                wait_time = self._calculate_wait_time(now)
                await asyncio.sleep(wait_time)

                now = time.time()
                self._clean_window(self.second_window, now, 1.0)
                self._clean_window(self.minute_window, now, 60.0)

            # 记录请求
            self.second_window.append(now)
            self.minute_window.append(now)

    def _clean_window(self, window: deque, now: float, duration: float):
        """清理时间窗口中的过期记录"""
        while window and now - window[0] > duration:
            window.popleft()

    def _calculate_wait_time(self, now: float) -> float:
        """计算需要等待的时间"""
        wait_times = []

        if len(self.second_window) >= self.rate_per_second:
            wait_times.append(1.0 - (now - self.second_window[0]))

        if len(self.minute_window) >= self.rate_per_minute:
            wait_times.append(60.0 - (now - self.minute_window[0]))

        return max(wait_times) if wait_times else 0.1
