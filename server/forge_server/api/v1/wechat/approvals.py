"""
[职责] 企业微信审批时间线 - Forge API 协调层端点
[场景] 前端时间线页面拉取当前视窗内的审批事件（请假/出差等），混入用户行
[可替换性] 若数据源从 WeComService 改为直接 DB 查询，只替换 fetch_approval_timeline 调用
"""

import logging
from datetime import date
from typing import Optional

from fastapi import Query, HTTPException

from forge_server.modules.auth.guard import guarded_router

from forge_server.modules.wechat.clients.wecom_service_client import fetch_approval_timeline

logger = logging.getLogger("forge.api.wechat.approvals")

# v4 开放模式: 前端时间线页消费, 登录即可 (旧版裸奔, 顺手收口)
router = guarded_router()


@router.get("/approvals/timeline")
async def get_approvals_timeline(
    start_date: date = Query(..., description="开始日期，格式 YYYY-MM-DD"),
    end_date:   date = Query(..., description="结束日期，格式 YYYY-MM-DD"),
    sp_types:   str  = Query("1,3,4,5,6", description="审批类型，逗号分隔"),
    sp_status:  int  = Query(2, description="审批状态：2=已通过"),
):
    """
    查询时间线视窗内的企业微信审批事件。

    - 内部调用 WeComService 的 timeline 端点获取原始数据
    - 过滤掉未关联 Forge 用户的记录（forge_user_id 为 null）
    - 返回前端可直接消费的格式
    """
    try:
        records = await fetch_approval_timeline(
            start_date=str(start_date),
            end_date=str(end_date),
            sp_types=sp_types,
            sp_status=sp_status,
        )
    except Exception as exc:
        logger.error("拉取 WeComService approval timeline 失败: %s", exc)
        raise HTTPException(status_code=503, detail="WeComService 不可达，请稍后重试")

    # 仅保留已关联 Forge 用户的记录
    linked = [r for r in records if r.get("forge_user_id")]

    return {
        "success": True,
        "data":    linked,
        "total":   len(linked),
    }
