"""
Approval detail sync service.
"""

import asyncio
import logging
import time
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from sqlmodel import Session, select

from ..core.database import engine
from forge_core.log_db import log_engine
from ..core.models import WeComApprovalDetail, WeComSyncTaskLog
from ._task_item import save_task_item
from .approval_time_parser import parse_approval_time_range
from .wecom.approvals import fetch_approval_detail, fetch_approval_sp_no_list_all

logger = logging.getLogger("wecom_service.services.approval_service")

APPROVAL_DETAIL_ENDPOINT = "/cgi-bin/oa/getapprovaldetail"
APPROVAL_SYNC_CONCURRENCY = 5
APPROVAL_HOURLY_APPLY_LOOKBACK_DAYS = 30
APPROVAL_EFFECTIVE_WINDOW_DAYS = 15
APPROVAL_NIGHTLY_BACKFILL_DAYS = 183
APPROVAL_HOURLY_MAX_ITEMS = 2000
APPROVAL_NIGHTLY_MAX_ITEMS = 5000


def build_hourly_sync_params(now: Optional[datetime] = None) -> Dict[str, Any]:
    now = now or datetime.now()
    return {
        "starttime": int(
            (now - timedelta(days=APPROVAL_HOURLY_APPLY_LOOKBACK_DAYS)).timestamp()
        ),
        "endtime": int(now.timestamp()),
        "max_items": APPROVAL_HOURLY_MAX_ITEMS,
        "concurrency": APPROVAL_SYNC_CONCURRENCY,
        "task_type": "scheduler_hourly",
        "sync_scope": "hourly_recent_apply_plus_effective_window",
        "effective_start": now - timedelta(days=APPROVAL_EFFECTIVE_WINDOW_DAYS),
        "effective_end": now + timedelta(days=APPROVAL_EFFECTIVE_WINDOW_DAYS),
    }


def build_nightly_sync_params(now: Optional[datetime] = None) -> Dict[str, Any]:
    now = now or datetime.now()
    return {
        "starttime": int(
            (now - timedelta(days=APPROVAL_NIGHTLY_BACKFILL_DAYS)).timestamp()
        ),
        "endtime": int(now.timestamp()),
        "max_items": APPROVAL_NIGHTLY_MAX_ITEMS,
        "concurrency": APPROVAL_SYNC_CONCURRENCY,
        "task_type": "scheduler_nightly",
        "sync_scope": "nightly_six_month_backfill",
        "effective_start": None,
        "effective_end": None,
    }


def _window_overlaps(
    start_time: Optional[datetime],
    end_time: Optional[datetime],
    window_start: datetime,
    window_end: datetime,
) -> bool:
    if start_time is None and end_time is None:
        return False
    if start_time is None:
        start_time = end_time
    if end_time is None:
        end_time = start_time
    return start_time <= window_end and end_time >= window_start


def should_persist_record(
    result: Dict[str, Any],
    existing: bool,
    effective_start: Optional[datetime],
    effective_end: Optional[datetime],
) -> bool:
    if existing:
        return True
    if effective_start is None or effective_end is None:
        return True

    start_time = result.get("start_time")
    end_time = result.get("end_time")
    if start_time or end_time:
        return _window_overlaps(start_time, end_time, effective_start, effective_end)

    apply_time = result.get("apply_time")
    if apply_time is None:
        return True
    if start_time is None and end_time is None:
        return True
    return effective_start <= apply_time <= effective_end


async def run_hourly_sync(now: Optional[datetime] = None) -> Dict[str, Any]:
    return await sync_approval_details(**build_hourly_sync_params(now))


async def run_nightly_backfill(now: Optional[datetime] = None) -> Dict[str, Any]:
    return await sync_approval_details(**build_nightly_sync_params(now))


async def sync_approval_details(
    starttime: int,
    endtime: int,
    filters: Optional[str] = None,
    max_items: int = 500,
    user_ids: Optional[List[str]] = None,
    concurrency: int = APPROVAL_SYNC_CONCURRENCY,
    task_type: str = "manual",
    sync_scope: Optional[str] = None,
    effective_start: Optional[datetime] = None,
    effective_end: Optional[datetime] = None,
) -> Dict[str, Any]:
    task_id = f"wecom_approval_sync_{uuid.uuid4().hex}"
    started_at = datetime.now()
    sync_scope = sync_scope or "manual_time_range"

    _create_task_log(
        task_id=task_id,
        started_at=started_at,
        task_type=task_type,
        sync_scope=sync_scope,
        request_params={
            "starttime": starttime,
            "endtime": endtime,
            "filters": filters,
            "max_items": max_items,
            "user_ids": user_ids or [],
            "concurrency": concurrency,
            "effective_start": effective_start.isoformat() if effective_start else None,
            "effective_end": effective_end.isoformat() if effective_end else None,
        },
    )

    stats: Dict[str, Any] = {
        "total": 0,
        "new_inserted": 0,
        "updated": 0,
        "failed": 0,
        "truncated": False,
        "skipped_out_of_scope": 0,
        "task_type": task_type,
        "sync_scope": sync_scope,
    }

    sp_no_list, list_error = await _collect_sp_no_list(
        starttime=starttime,
        endtime=endtime,
        filters=filters,
        max_items=max_items,
        user_ids=user_ids,
        stats=stats,
    )
    if list_error is not None:
        _finalize_approval_task(
            task_id=task_id,
            stats=stats,
            error_msg=list_error,
            response_body={"success": False, "message": list_error, "stats": stats},
        )
        return {
            "success": False,
            "task_id": task_id,
            "message": list_error,
            "stats": stats,
        }

    fetch_results = await _fetch_approval_details(
        sp_no_list=sp_no_list,
        concurrency=concurrency,
    )

    with Session(engine) as session:
        for result in fetch_results:
            sp_no = result.get("sp_no")
            item_started = time.perf_counter()

            if "error" in result:
                stats["failed"] += 1
                save_task_item(task_id, {
                    "item_id": sp_no,
                    "status": "failed",
                    "duration_ms": round((time.perf_counter() - item_started) * 1000, 2),
                    "error": result["error"],
                })
                continue

            try:
                existing = session.exec(
                    select(WeComApprovalDetail).where(WeComApprovalDetail.sp_no == sp_no)
                ).first()
                if not should_persist_record(
                    result=result,
                    existing=existing is not None,
                    effective_start=effective_start,
                    effective_end=effective_end,
                ):
                    stats["skipped_out_of_scope"] += 1
                    save_task_item(task_id, {
                        "item_id": sp_no,
                        "status": "skipped",
                        "duration_ms": round((time.perf_counter() - item_started) * 1000, 2),
                    })
                    continue

                if existing:
                    existing.userid = result["userid"]
                    existing.sp_type = result["sp_type"]
                    existing.sp_name = result["sp_name"]
                    existing.template_id = result["template_id"]
                    existing.sp_status = result["sp_status"]
                    existing.apply_time = result["apply_time"]
                    existing.raw_info = result["info"]
                    existing.start_time = result.get("start_time")
                    existing.end_time = result.get("end_time")
                    existing.updated_at = datetime.now()
                    session.add(existing)
                    stats["updated"] += 1
                    item_status = "updated"
                else:
                    session.add(
                        WeComApprovalDetail(
                            sp_no=sp_no,
                            userid=result["userid"],
                            sp_type=result["sp_type"],
                            sp_name=result["sp_name"],
                            template_id=result["template_id"],
                            sp_status=result["sp_status"],
                            apply_time=result["apply_time"],
                            raw_info=result["info"],
                            start_time=result.get("start_time"),
                            end_time=result.get("end_time"),
                        )
                    )
                    stats["new_inserted"] += 1
                    item_status = "new"
                session.commit()
                save_task_item(task_id, {
                    "item_id": sp_no,
                    "status": item_status,
                    "duration_ms": round((time.perf_counter() - item_started) * 1000, 2),
                })
            except Exception as exc:
                session.rollback()
                stats["failed"] += 1
                save_task_item(task_id, {
                    "item_id": sp_no,
                    "status": "failed",
                    "duration_ms": round((time.perf_counter() - item_started) * 1000, 2),
                    "error": str(exc),
                })

    message = (
        f"审批同步完成 共 {stats['total']}，新建 {stats['new_inserted']}，"
        f"更新 {stats['updated']}，失败 {stats['failed']}，范围外跳过 {stats['skipped_out_of_scope']}"
    )
    logger.info(message)
    response_body = {
        "success": True,
        "task_id": task_id,
        "message": message,
        "stats": stats,
    }
    _finalize_approval_task(
        task_id=task_id,
        stats=stats,
        response_body=response_body,
    )
    return response_body


async def _collect_sp_no_list(
    starttime: int,
    endtime: int,
    filters: Optional[str],
    max_items: int,
    user_ids: Optional[List[str]],
    stats: Dict[str, Any],
) -> tuple[List[str], Optional[str]]:
    if user_ids:
        all_sp_no_list: List[str] = []
        for userid in user_ids:
            user_filters = f'{{"applyer": [{{"userid": "{userid}"}}]}}'
            error_result, sp_list_data = await fetch_approval_sp_no_list_all(
                starttime=starttime,
                endtime=endtime,
                filters=user_filters,
                max_items=max_items,
            )
            if error_result is not None:
                stats["failed"] += 1
                logger.warning(
                    "按用户拉取审批列表失败 userid=%s errmsg=%s",
                    userid,
                    error_result.get("errmsg", "unknown error"),
                )
                continue
            all_sp_no_list.extend(sp_list_data.get("sp_no_list", []) or [])
            if sp_list_data.get("truncated"):
                stats["truncated"] = True

        sp_no_list = list(dict.fromkeys(all_sp_no_list))
        stats["total"] = len(sp_no_list)
        return sp_no_list, None

    error_result, sp_list_data = await fetch_approval_sp_no_list_all(
        starttime=starttime,
        endtime=endtime,
        filters=filters,
        max_items=max_items,
    )
    if error_result is not None:
        error_msg = f"获取审批列表失败: {error_result.get('errmsg', 'unknown error')}"
        logger.error(error_msg)
        return [], error_msg

    sp_no_list = sp_list_data.get("sp_no_list", []) or []
    stats["total"] = len(sp_no_list)
    stats["truncated"] = sp_list_data.get("truncated", False)
    return sp_no_list, None


async def _fetch_approval_details(
    sp_no_list: List[str],
    concurrency: int,
) -> List[Dict[str, Any]]:
    semaphore = asyncio.Semaphore(concurrency)

    async def _fetch_one(sp_no: str) -> Dict[str, Any]:
        async with semaphore:
            try:
                resp = await fetch_approval_detail(sp_no)
                if resp.get("errcode") != 0:
                    return {"sp_no": sp_no, "error": f"errcode={resp.get('errcode')}"}

                info = resp.get("info", {})
                if not info:
                    return {"sp_no": sp_no, "error": "info empty"}

                applyer_info = info.get("applyer", {})
                userid = applyer_info.get("userid", "")
                sp_name = info.get("sp_name", "")
                template_id = info.get("template_id", "")
                sp_status = info.get("sp_status", 0)
                apply_time_ts = info.get("apply_time")

                sp_type = 0
                if sp_name:
                    try:
                        sp_type = int(sp_name.split("、")[0])
                    except (ValueError, IndexError):
                        logger.debug("审批类型解析失败 sp_no=%s sp_name=%s", sp_no, sp_name)

                if not userid or not sp_name:
                    return {"sp_no": sp_no, "error": "missing userid or sp_name"}

                apply_time = None
                if apply_time_ts:
                    try:
                        apply_time = datetime.fromtimestamp(int(apply_time_ts))
                    except (ValueError, TypeError):
                        logger.debug(
                            "申请时间解析失败 sp_no=%s apply_time_ts=%s",
                            sp_no,
                            apply_time_ts,
                        )

                start_time, end_time = parse_approval_time_range(info, sp_type)
                return {
                    "sp_no": sp_no,
                    "info": info,
                    "userid": userid,
                    "sp_type": sp_type,
                    "sp_name": sp_name,
                    "template_id": template_id,
                    "sp_status": sp_status,
                    "apply_time": apply_time,
                    "start_time": start_time,
                    "end_time": end_time,
                }
            except Exception as exc:
                return {"sp_no": sp_no, "error": str(exc)}

    logger.debug("拉取审批详情 count=%d concurrency=%d", len(sp_no_list), concurrency)
    return await asyncio.gather(*[_fetch_one(sp_no) for sp_no in sp_no_list])


def _create_task_log(
    task_id: str,
    started_at: datetime,
    task_type: str,
    sync_scope: str,
    request_params: Dict[str, Any],
) -> None:
    with Session(log_engine) as session:
        session.add(
            WeComSyncTaskLog(
                task_id=task_id,
                start_time=started_at,
                total=0,
                success=0,
                failed=0,
                api_str=APPROVAL_DETAIL_ENDPOINT,
                retry_count=0,
                task_type=task_type,
                sync_scope=sync_scope,
                request_params=request_params,
            )
        )
        session.commit()


def _finalize_approval_task(
    task_id: str,
    stats: Dict[str, Any],
    error_msg: Optional[str] = None,
    response_body: Optional[Dict[str, Any]] = None,
) -> None:
    """回写任务汇总统计。明细由循环内 save_task_item 流式写入，无需在此处理。"""
    with Session(log_engine) as session:
        task = session.exec(
            select(WeComSyncTaskLog).where(WeComSyncTaskLog.task_id == task_id)
        ).first()
        if not task:
            return
        task.total = stats.get("total", 0)
        task.success = stats.get("new_inserted", 0) + stats.get("updated", 0)
        task.failed = stats.get("failed", 0)
        task.truncated = stats.get("truncated", False)
        if error_msg:
            task.error_summary = error_msg
        if response_body is not None:
            task.response_body = response_body
        task.end_time = datetime.now()
        session.add(task)
        session.commit()
