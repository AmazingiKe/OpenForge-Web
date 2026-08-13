"""
[职责] 封装对 WeComService（端口 21868）的 HTTP 调用
[场景] Forge API 协调层需要查询 WeComService 本地 DB 数据时使用
[可替换性] 若 WeComService 地址变更，只需修改 WECOM_SERVICE_BASE_URL 常量
"""

import logging
from typing import Any, Dict, List, Optional
import httpx

logger = logging.getLogger("forge.wechat.clients.wecom_service")

# WeComService 内部服务地址（同机部署，走 localhost）
WECOM_SERVICE_BASE_URL = "http://127.0.0.1:21868"

# HTTP 超时配置（秒）
_TIMEOUT = httpx.Timeout(10.0, connect=5.0)


async def fetch_approval_timeline(
    start_date: str,
    end_date: str,
    sp_types: str = "1,3,4,5,6",
    sp_status: int = 2,
) -> List[Dict[str, Any]]:
    """
    调用 WeComService GET /api/wecom/approvals/timeline，返回审批记录列表。

    Args:
        start_date: 开始日期，格式 YYYY-MM-DD
        end_date:   结束日期，格式 YYYY-MM-DD
        sp_types:   审批类型，逗号分隔，如 "1,3,4,5,6"
        sp_status:  审批状态，默认 2（已通过）

    Returns:
        审批记录列表（含 forge_user_id 字段）

    Raises:
        httpx.HTTPError: 当 WeComService 不可达时抛出
    """
    url = f"{WECOM_SERVICE_BASE_URL}/api/wecom/approvals/timeline"
    params = {
        "start_date": start_date,
        "end_date":   end_date,
        "sp_types":   sp_types,
        "sp_status":  sp_status,
    }

    async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
        resp = await client.get(url, params=params)
        resp.raise_for_status()
        body = resp.json()

    if not body.get("success"):
        logger.warning("WeComService timeline 查询失败: %s", body.get("message"))
        return []

    return body.get("data", [])
