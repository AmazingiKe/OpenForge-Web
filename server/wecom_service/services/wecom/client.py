import logging
from typing import Any, Dict, Optional

import httpx

from ...core.config import settings
from ...core.models import SecretKey
from ..token_manager import manager

logger = logging.getLogger("wecom_service.services.wecom.client")


async def call_wecom_api(
    endpoint: str,
    method: str = "GET",
    params: Optional[Dict[str, Any]] = None,
    data: Optional[Dict[str, Any]] = None,
    secret_key: SecretKey = SecretKey.WECHAT_AGENT_SECRET,
) -> Dict[str, Any]:
    """
    通过统一代理网关调用企业微信 API 的基础函数。

    - 负责拼装请求 URL、query 参数与 body, 并附带 access_token
    - 通过阿里云侧 `WECHAT_SERVER_API_URL` 做统一出口, 便于网络与审计控制
    - 上层各类企业微信服务函数(`departments.py` / `approvals.py` 等)均复用此函数

    参数说明:
    - `endpoint`: 企业微信开放接口路径, 例如 `/cgi-bin/user/list`
    - `method`: HTTP 方法, 目前主要为 `GET` / `POST`
    - `params`: 透传给企业微信接口的 query 参数(会自动追加 `access_token`)
    - `data`: POST 请求的 JSON body
    - `secret_key`: 决定使用哪一类凭证去获取 access_token
    """
    # 拷贝一份, 避免直接修改调用方传入的 dict
    request_params = dict(params or {})
    # 统一在这里追加 access_token, 调用方无需关心 token 细节
    request_params["access_token"] = manager.get_token(secret_key)

    # 真实企业微信接口地址
    wecom_url = f"https://qyapi.weixin.qq.com{endpoint}"
    # 阿里云代理服务地址, 所有请求最终都由该代理转发
    proxy_url = f"{settings.WECHAT_SERVER_API_URL}/api/wecom/proxy"

    request_body = data or {}
    payload = {
        "url": wecom_url,
        "method": method.upper(),
        "params": request_params,
        "data": request_body,
    }

    headers = {
        "X-API-Key": settings.WECHAT_SERVER_API_KEY,
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient() as client:
        try:
            response = await client.post(
                url=proxy_url,
                json=payload,
                headers=headers,
                timeout=30.0,
            )
            try:
                # 代理服务正常返回 JSON 时, 直接解析为字典返回
                result: Dict[str, Any] = response.json()
            except Exception:
                # 某些异常场景可能返回非 JSON 内容, 这里兜底为 raw 文本
                result = {"errcode": 0, "errmsg": "ok", "raw_data": response.text}

            # 在返回体中追加元信息，便于上层记录到审计表中
            result["_meta"] = {
                "request": {
                    "endpoint": endpoint,
                    "wecom_url": wecom_url,
                    "proxy_url": proxy_url,
                    "method": method.upper(),
                    "params": request_params,
                    "data": request_body,
                    "headers": headers,
                },
                "response": {
                    "status_code": response.status_code,
                    "headers": dict(response.headers),
                },
            }
            return result
        except Exception as exc:
            # 网络/代理等异常, 统一包装为负数错误码, 上层可据此判定为“代理层异常”
            logger.error("企业微信 API 代理请求失败: %s", exc)
            result = {"errcode": -2, "errmsg": f"Proxy request error: {str(exc)}"}
            result["_meta"] = {
                "request": {
                    "endpoint": endpoint,
                    "wecom_url": wecom_url,
                    "proxy_url": proxy_url,
                    "method": method.upper(),
                    "params": request_params,
                    "data": request_body,
                    "headers": headers,
                },
                "response": None,
            }
            return result
