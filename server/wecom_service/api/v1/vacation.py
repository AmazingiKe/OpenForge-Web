"""
[职责] 假期余额查询与同步端点
[场景] 手动触发批量同步，以及按 userid 查询本地快照
[可替换性] 同步改为异步 Background Task 只需将 sync_all_vacation_balances 包装为 BackgroundTasks
"""

from fastapi import APIRouter, HTTPException

from ...services.vacation_service import (
    get_user_vacation_balances,
    get_user_vacation_hours_and_days,
    sync_all_vacation_balances,
)

router = APIRouter()


@router.post("/sync")
async def trigger_vacation_sync():
    """批量同步所有已启用成员的假期余额到本地快照表。"""
    return await sync_all_vacation_balances()


@router.get("/{userid}")
def get_vacation_balances(userid: str):
    """查询指定成员的本地假期余额快照（按 wecom_userid）。"""
    balances = get_user_vacation_balances(userid=userid)
    if not balances:
        raise HTTPException(
            status_code=404, detail=f"No vacation balance found for {userid}"
        )
    return {"userid": userid, "balances": balances}


@router.get("/{userid}/summary")
def get_vacation_summary(userid: str):
    """
    查询指定成员的假期余额汇总（小时 & 天数）。

    返回值：
      - hours: 剩余小时数（float）
      - days: 剩余天数，0.5天颗粒度（float）
          例：8小时=1天，4小时=0.5天，向下取整
    """
    total_hours, total_days = get_user_vacation_hours_and_days(userid=userid)
    return {
        "userid": userid,
        "hours": total_hours,
        "days": total_days,
    }
