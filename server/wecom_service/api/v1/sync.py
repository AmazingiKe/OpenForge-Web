"""
[职责] 企业微信同步专用端点
[场景] 手动触发部门同步，不与查询路由混合
"""

import logging
from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Query

from ...services.sync_service import (
    sync_all_departments,
    sync_all_users,
    sync_single_department,
    sync_single_department_users,
)
from ...services.approval_service import sync_approval_details

logger = logging.getLogger("wecom_service.api.v1.sync")

router = APIRouter()


@router.post("/department")
async def sync_department_data(
    mode: Literal["single", "all"] = Query("single", description="同步模式"),
    department_id: Optional[int] = Query(None, description="部门ID，single 模式必填"),
    force: bool = Query(False, description="是否强制覆盖写入"),
):
    """手动触发部门同步（使用 parameters 透传 single/all 模式）"""
    if mode == "all":
        return await sync_all_departments(force=force)

    if department_id is None:
        return {
            "success": False,
            "message": "single 模式必须传 department_id",
            "data": None,
        }

    return await sync_single_department(
        department_id=department_id,
        force=force,
    )


@router.post("/users")
async def sync_users_data(
    mode: Literal["single", "all"] = Query("single", description="同步模式"),
    department_id: Optional[int] = Query(None, description="部门ID，single 模式必填"),
    force: bool = Query(False, description="是否强制覆盖写入"),
):
    """手动触发人员同步（使用 parameters 透传 single/all 模式）"""
    if mode == "all":
        return await sync_all_users(force=force)

    if department_id is None:
        return {
            "success": False,
            "message": "single 模式必须传 department_id",
            "data": None,
        }

    return await sync_single_department_users(
        department_id=department_id,
        force=force,
    )


@router.post("/approval-detail")
async def sync_approval_detail_data(
    starttime: int = Query(..., description="开始时间（秒级时间戳）"),
    endtime: int = Query(..., description="结束时间（秒级时间戳）"),
    filters: Optional[str] = Query(
        None, description="过滤条件（JSON 字符串，批量模式用）"
    ),
    max_items: int = Query(500, description="每次查询的最大审批数"),
    user_ids: Optional[str] = Query(
        None, description="指定用户ID列表，逗号分隔（如 userid1,userid2）"
    ),
    concurrency: int = Query(
        5, description="并发拉取详情的数量（默认 5，企微上限 10 QPS）"
    ),
):
    """
    手动触发审批详情同步

    两种用法：
    1. 批量模式 - 按时间段拉所有人的审批
       POST /api/wecom/sync/approval-detail?starttime=1705920000&endtime=1705923600

    2. 用户维度 - 为指定用户拉审批
       POST /api/wecom/sync/approval-detail?starttime=1705920000&endtime=1705923600&user_ids=userid1,userid2
    """
    parsed_user_ids = None
    if user_ids:
        parsed_user_ids = [uid.strip() for uid in user_ids.split(",") if uid.strip()]

    return await sync_approval_details(
        starttime=starttime,
        endtime=endtime,
        filters=filters,
        max_items=max_items,
        user_ids=parsed_user_ids,
        concurrency=concurrency,
        task_type="manual",
        sync_scope="manual_time_range",
    )


def _iter_month_ranges(start_month: str, end_month: str) -> List[tuple]:
    """
    [职责] 生成月份时间范围列表
    [场景] 批量按月同步时自动拆分时间段
    [返回] [(starttime, endtime, month_label), ...]
    """
    try:
        year, month = map(int, start_month.split("-"))
        ey, em = map(int, end_month.split("-"))
    except (ValueError, IndexError):
        raise ValueError("年月格式不正确，应为 YYYY-MM，如 2025-10")

    if not (1 <= month <= 12 and 1 <= em <= 12):
        raise ValueError("月份必须在 1-12 之间")

    ranges = []
    while (year, month) <= (ey, em):
        # 当月第一天 00:00:00
        start = int(datetime(year, month, 1).timestamp())
        # 下月第一天 00:00:00
        if month == 12:
            end = int(datetime(year + 1, 1, 1).timestamp())
            next_year, next_month = year + 1, 1
        else:
            end = int(datetime(year, month + 1, 1).timestamp())
            next_year, next_month = year, month + 1

        ranges.append((start, end, f"{year:04d}-{month:02d}"))
        year, month = next_year, next_month

    return ranges


@router.post("/approval-detail-range")
async def sync_approval_detail_range(
    start_month: str = Query(..., description="起始年月，格式 YYYY-MM（如 2025-10）"),
    end_month: str = Query(..., description="结束年月，格式 YYYY-MM（含此月，如 2026-02）"),
    filters: Optional[str] = Query(
        None, description="过滤条件（JSON 字符串）"
    ),
    max_items: int = Query(500, description="每月查询的最大审批数"),
    user_ids: Optional[str] = Query(
        None, description="指定用户ID列表，逗号分隔（如 userid1,userid2）"
    ),
    concurrency: int = Query(
        5, description="并发拉取详情的数量（默认 5，企微上限 10 QPS）"
    ),
):
    """
    按月份范围批量同步审批详情

    逐月调用同步接口，自动拆分时间段。
    返回每月明细 + 总计统计。

    用法：
      POST /api/wecom/sync/approval-detail-range?start_month=2025-10&end_month=2026-02
    """
    try:
        month_ranges = _iter_month_ranges(start_month, end_month)
    except ValueError as e:
        return {
            "success": False,
            "message": str(e),
            "months_total": 0,
            "stats_by_month": [],
            "stats_total": {},
        }

    logger.info(
        "开始按月批量同步审批，范围 %s - %s，共 %d 个月",
        start_month,
        end_month,
        len(month_ranges),
    )

    parsed_user_ids = None
    if user_ids:
        parsed_user_ids = [uid.strip() for uid in user_ids.split(",") if uid.strip()]

    # 汇总统计
    stats_by_month: List[Dict[str, Any]] = []
    total_stats: Dict[str, Any] = {
        "total": 0,
        "new_inserted": 0,
        "updated": 0,
        "failed": 0,
    }

    # 逐月顺序调用（不并发，避免压爆企微 API）
    for starttime, endtime, month_label in month_ranges:
        logger.info("同步月份 %s (ts: %d - %d)", month_label, starttime, endtime)

        try:
            result = await sync_approval_details(
                starttime=starttime,
                endtime=endtime,
                filters=filters,
                max_items=max_items,
                user_ids=parsed_user_ids,
                concurrency=concurrency,
                task_type="manual",
                sync_scope=f"manual_month_range:{month_label}",
            )

            if result.get("success"):
                month_stats = result.get("stats", {})
                stats_by_month.append({
                    "month": month_label,
                    "total": month_stats.get("total", 0),
                    "new_inserted": month_stats.get("new_inserted", 0),
                    "updated": month_stats.get("updated", 0),
                    "failed": month_stats.get("failed", 0),
                })

                # 累加到总计
                total_stats["total"] += month_stats.get("total", 0)
                total_stats["new_inserted"] += month_stats.get("new_inserted", 0)
                total_stats["updated"] += month_stats.get("updated", 0)
                total_stats["failed"] += month_stats.get("failed", 0)

                logger.info(
                    "月份 %s 同步完成：新增 %d，更新 %d，失败 %d",
                    month_label,
                    month_stats.get("new_inserted", 0),
                    month_stats.get("updated", 0),
                    month_stats.get("failed", 0),
                )
            else:
                logger.warning(
                    "月份 %s 同步失败: %s", month_label, result.get("message", "unknown")
                )
                stats_by_month.append({
                    "month": month_label,
                    "total": 0,
                    "new_inserted": 0,
                    "updated": 0,
                    "failed": 1,
                    "error": result.get("message"),
                })
                total_stats["failed"] += 1

        except Exception as e:
            logger.error("月份 %s 同步异常: %s", month_label, e)
            stats_by_month.append({
                "month": month_label,
                "total": 0,
                "new_inserted": 0,
                "updated": 0,
                "failed": 1,
                "error": str(e),
            })
            total_stats["failed"] += 1

    logger.info(
        "全部月份同步完成：总数 %d，新增 %d，更新 %d，失败 %d",
        total_stats["total"],
        total_stats["new_inserted"],
        total_stats["updated"],
        total_stats["failed"],
    )

    return {
        "success": True,
        "months_total": len(month_ranges),
        "stats_by_month": stats_by_month,
        "stats_total": total_stats,
    }
