"""
FastAPI 日志中间件

职责: 给每个请求注入 request_id，并以结构化字段输出访问日志
场景: 由 sink 路由到 access_logs 表（event_type=api_request）
"""

import time
import uuid
from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp
from forge_core.logger import logger


class LoggingMiddleware(BaseHTTPMiddleware):
    """API 请求日志中间件"""

    def __init__(self, app: ASGIApp):
        super().__init__(app)

    async def dispatch(self, request: Request, call_next):
        request_id = str(uuid.uuid4())[:8]
        start_time = time.time()
        request.state.request_id = request_id
        client_ip = request.client.host if request.client else None

        try:
            response = await call_next(request)
            duration_ms = round((time.time() - start_time) * 1000, 2)
            logger.bind(
                request_id=request_id,
                event_type="api_request",
                method=request.method,
                path=request.url.path,
                status_code=response.status_code,
                duration_ms=duration_ms,
                ip=client_ip,
            ).info(
                f"{request.method} {request.url.path} {response.status_code} {duration_ms}ms"
            )
            response.headers["X-Request-ID"] = request_id
            return response

        except Exception as e:
            duration_ms = round((time.time() - start_time) * 1000, 2)
            logger.bind(
                request_id=request_id,
                method=request.method,
                path=request.url.path,
                duration_ms=duration_ms,
                ip=client_ip,
            ).exception(
                f"{request.method} {request.url.path} CRASHED {duration_ms}ms: {e}"
            )
            raise
