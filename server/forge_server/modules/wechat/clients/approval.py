# 企业微信 - 审批接口客户端

from typing import List, Dict, Any
from datetime import datetime
from forge_server.modules.wechat.core.api_client import BaseAPIClient
from forge_server.core.config import config
from forge_server.modules.wechat.constants import (
    ENDPOINT_GET_APPROVAL_DATA,
    ENDPOINT_GET_APPROVAL_DETAIL,
    DEFAULT_PAGE_SIZE
)
import logging

logger = logging.getLogger("forge.wechat.approval")


class ApprovalClient(BaseAPIClient):
    """
    企业微信审批接口客户端

    功能：
    - 获取审批数据（getapprovaldata）
    - 支持按时间范围查询
    - 支持分页
    """

    def get_api_name(self) -> str:
        return "Approval"

    async def get_approval_data(
        self,
        start_time: datetime,
        end_time: datetime,
        template_id: str = None,
        cursor: int = 0,
        size: int = DEFAULT_PAGE_SIZE
    ) -> Dict[str, Any]:
        """
        获取审批数据

        Args:
            start_time: 开始时间
            end_time: 结束时间
            template_id: 审批模板ID（不传则获取所有）
            cursor: 分页游标
            size: 每页数量（最大100）

        Returns:
            {
                "sp_no_list": [...],  # 审批单号列表
                "next_cursor": 100
            }
        """
        template_id = template_id or config.WECHAT_APPROVAL_TEMPLATE_ID

        payload = {
            "starttime": int(start_time.timestamp()),
            "endtime": int(end_time.timestamp()),
            "cursor": cursor,
            "size": min(size, 100)
        }

        if template_id:
            payload["filters"] = [
                {
                    "key": "template_id",
                    "value": template_id
                }
            ]

        logger.info(f"获取审批数据: {start_time} ~ {end_time}")
        result = await self.post(ENDPOINT_GET_APPROVAL_DATA, json=payload)

        return {
            "sp_no_list": result.get("sp_no_list", []),
            "next_cursor": result.get("next_cursor", 0)
        }

    async def get_approval_detail(self, sp_no: str) -> Dict[str, Any]:
        """
        获取单个审批单详情

        Args:
            sp_no: 审批单号

        Returns:
            审批单完整数据
        """
        payload = {"sp_no": sp_no}

        result = await self.post(ENDPOINT_GET_APPROVAL_DETAIL, json=payload)
        return result.get("info", {})

    async def get_all_approvals(
        self,
        start_time: datetime,
        end_time: datetime,
        template_id: str = None
    ) -> List[str]:
        """
        获取时间范围内所有审批单号（自动处理分页）
        """
        all_sp_nos = []
        cursor = 0

        while True:
            result = await self.get_approval_data(
                start_time=start_time,
                end_time=end_time,
                template_id=template_id,
                cursor=cursor
            )

            sp_nos = result.get("sp_no_list", [])
            all_sp_nos.extend(sp_nos)

            next_cursor = result.get("next_cursor", 0)
            if next_cursor == 0 or len(sp_nos) == 0:
                break

            cursor = next_cursor

        logger.info(f"共获取{len(all_sp_nos)}个审批单")
        return all_sp_nos
