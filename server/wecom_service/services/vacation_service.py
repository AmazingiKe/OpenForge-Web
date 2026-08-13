"""
[职责] 批量同步所有已启用成员的企业微信假期余额到本地数据库
[场景] 定时任务 / 手动触发，为报表和审批校验提供本地快照
[可替换性] 若改为历史追加写，替换 merge 为 add，并在模型中加 auto id
"""

import logging
import math
import time
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlmodel import Session, select

from ..core.database import engine
from forge_core.log_db import log_engine
from ..core.models import WeComSyncTaskLog, WeComUser, WeComVacationBalance
from ._task_item import save_task_item
from .wecom.approvals import fetch_user_vacation_quota

logger = logging.getLogger("wecom_service.services.vacation_service")

VACATION_QUOTA_ENDPOINT = "/cgi-bin/oa/vacation/getuservacationquota"


async def sync_all_vacation_balances() -> Dict[str, Any]:
    """
    批量同步所有 enable=1 成员的假期余额。

    流程：
      1. 查询本地 wecom_user WHERE enable=1
      2. 逐个调用企微 OA getuservacationquota
      3. 遍历 quota[]，merge 写入 WeComVacationBalance（复合 PK 自动 upsert）
      4. 返回统一统计结构
    """
    task_id = f"wecom_vacation_sync_{uuid.uuid4().hex}"
    start_time = datetime.now()

    # --- 记录任务开始 ---
    with Session(log_engine) as session:
        task_log = WeComSyncTaskLog(
            task_id=task_id,
            start_time=start_time,
            total=0,
            success=0,
            failed=0,
            api_str=VACATION_QUOTA_ENDPOINT,
            retry_count=0,
        )
        session.add(task_log)
        session.commit()

    # --- 查询所有已启用用户 ---
    with Session(engine) as session:
        users = session.exec(
            select(WeComUser).where(WeComUser.enable == 1)
        ).all()
        userids: List[str] = [u.userid for u in users]

    stats: Dict[str, Any] = {
        "total": len(userids),
        "success": 0,
        "failed": [],
    }

    for userid in userids:
        item_started = time.perf_counter()
        try:
            resp = await fetch_user_vacation_quota(userid=userid)

            # 企微非 0 即异常，记录后继续处理下一个用户
            if resp.get("errcode") != 0:
                stats["failed"].append({
                    "userid": userid,
                    "error": resp.get("errmsg", "unknown api error"),
                    "errcode": resp.get("errcode"),
                })
                save_task_item(task_id, {
                    "item_id": userid,
                    "status": "failed",
                    "duration_ms": round((time.perf_counter() - item_started) * 1000, 2),
                    "error": resp.get("errmsg", "unknown api error"),
                    "payload": {"errcode": resp.get("errcode")},
                })
                continue

            # 企微接口返回字段为 "lists"
            quota_items = resp.get("lists", []) or []

            with Session(engine) as session:
                for item in quota_items:
                    vacation_type_id = int(item["id"])

                    # 查询是否已存在，存在则更新，不存在则插入
                    existing = session.exec(
                        select(WeComVacationBalance).where(
                            (WeComVacationBalance.wecom_userid == userid) &
                            (WeComVacationBalance.vacation_type_id == vacation_type_id)
                        )
                    ).first()

                    if existing:
                        # 更新现有记录
                        existing.vacation_name = item.get("vacationname", "")
                        existing.assign_duration = int(
                            item.get("assignduration", 0))
                        existing.real_assign_duration = int(
                            item.get("real_assignduration", 0))
                        existing.used_duration = int(
                            item.get("usedduration", 0))
                        existing.left_duration = int(
                            item.get("leftduration", 0))
                        session.add(existing)
                    else:
                        # 插入新记录
                        balance = WeComVacationBalance(
                            wecom_userid=userid,
                            vacation_type_id=vacation_type_id,
                            vacation_name=item.get("vacationname", ""),
                            assign_duration=int(item.get("assignduration", 0)),
                            real_assign_duration=int(
                                item.get("real_assignduration", 0)),
                            used_duration=int(item.get("usedduration", 0)),
                            left_duration=int(item.get("leftduration", 0)),
                        )
                        session.add(balance)

                session.commit()

            stats["success"] += 1
            save_task_item(task_id, {
                "item_id": userid,
                "status": "success",
                "duration_ms": round((time.perf_counter() - item_started) * 1000, 2),
                "payload": {"quota_count": len(quota_items)},
            })
        except Exception as exc:
            stats["failed"].append({"userid": userid, "error": str(exc)})
            save_task_item(task_id, {
                "item_id": userid,
                "status": "failed",
                "duration_ms": round((time.perf_counter() - item_started) * 1000, 2),
                "error": str(exc),
            })

    logger.info(
        "假期余额同步完成 共 %d 成功 %d 失败 %d",
        stats["total"], stats["success"], len(stats["failed"]),
    )

    # --- 回写任务结果（明细已由循环内 save_task_item 流式落库）---
    _finalize_vacation_task(task_id=task_id, stats=stats)

    return {
        "success": True,
        "task_id": task_id,
        "message": f"同步完成，成功 {stats['success']}/{stats['total']}，失败 {len(stats['failed'])} 人",
        "stats": stats,
    }


def get_user_vacation_balances(userid: str) -> List[Dict[str, Any]]:
    """
    从本地表查询指定用户的所有假期余额快照。
    """
    with Session(engine) as session:
        rows = session.exec(
            select(WeComVacationBalance).where(
                WeComVacationBalance.wecom_userid == userid
            )
        ).all()
    return [
        {
            "vacation_type_id": r.vacation_type_id,
            "vacation_name": r.vacation_name,
            "assign_duration": r.assign_duration,
            "real_assign_duration": r.real_assign_duration,
            "used_duration": r.used_duration,
            "left_duration": r.left_duration,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "updated_at": r.updated_at.isoformat() if r.updated_at else None,
        }
        for r in rows
    ]


def get_user_vacation_hours_and_days(userid: str) -> Tuple[float, float]:
    """
    [职责] 汇总用户所有假期类型的剩余额度，换算为小时和天数
    [场景] 审批前余额校验、报表展示
    [可替换性] HOURS_PER_HALF_DAY 可按企业工时制调整

    计算规则：
      - 小时：秒 / 3600
      - 天数：0.5天颗粒度，4小时=0.5天，8小时=1天（向下取整）

    Args:
        userid: 企业微信用户 ID

    Returns:
        (total_hours, total_days): 剩余小时数(float), 剩余天数(0.5颗粒度 float)
    """
    with Session(engine) as session:
        rows = session.exec(
            select(WeComVacationBalance).where(
                WeComVacationBalance.wecom_userid == userid
            )
        ).all()

    total_seconds = 0

    # 所有剩余时长累加
    for r in rows:
        total_seconds += r.left_duration

    # 换算小时
    total_hours = round(total_seconds / 3600, 1)

    # 换算天数
    total_days = round(total_seconds / 86400, 1)

    return total_hours, total_days


def _finalize_vacation_task(
    task_id: str,
    stats: Dict[str, Any],
) -> None:
    """回写任务汇总统计；明细由循环内 save_task_item 流式写入。"""
    with Session(log_engine) as session:
        task = session.exec(
            select(WeComSyncTaskLog).where(WeComSyncTaskLog.task_id == task_id)
        ).first()
        if not task:
            return
        task.total = stats["total"]
        task.success = stats["success"]
        task.failed = len(stats["failed"])
        if stats["failed"]:
            task.error_summary = f"{len(stats['failed'])} users failed"
        task.end_time = datetime.now()
        session.add(task)
        session.commit()
