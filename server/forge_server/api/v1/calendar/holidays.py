# Forge API - Calendar Module - Holidays Router
# 节假日日历查询

from typing import List, Optional

from fastapi import Depends, HTTPException
from sqlmodel import Session

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.calendar.constants import HolidayCalendarType, HolidayDayType
from forge_server.modules.calendar.schemas import HolidayDayResponse
from forge_server.modules.calendar.service import HolidayService

# 日历是全页面共用基础字典, 读端 auth_only 防连锁 403; 写端(将来管理 UI)归 SETTINGS.EDIT
router = guarded_router("SETTINGS", label="系统设置")

# 区间查询上限（年）：防御性兜底，防止误传超大区间全表拉取
MAX_QUERY_RANGE_YEARS = 5

_VALID_DAY_TYPES = {item.value for item in HolidayDayType}


@router.get("", response_model=List[HolidayDayResponse], auth_only=True)
def list_holiday_days(
    start: str,
    end: str,
    day_types: Optional[str] = None,
    session: Session = Depends(get_session),
):
    """查询日期区间内的节假日日历行

    start / end: 'YYYY-MM-DD' 闭区间
    day_types:   逗号分隔的 HolidayDayType 过滤（缺省返回全部类型）
    """
    if len(start) != 10 or len(end) != 10:
        raise HTTPException(status_code=400, detail="日期格式必须为 YYYY-MM-DD")
    if end < start:
        raise HTTPException(status_code=400, detail="end 不能早于 start")
    if int(end[0:4]) - int(start[0:4]) > MAX_QUERY_RANGE_YEARS:
        raise HTTPException(status_code=400, detail=f"查询区间不能超过 {MAX_QUERY_RANGE_YEARS} 年")

    parsed_day_types: Optional[List[str]] = None
    if day_types:
        parsed_day_types = [item.strip() for item in day_types.split(",") if item.strip()]
        invalid = [item for item in parsed_day_types if item not in _VALID_DAY_TYPES]
        if invalid:
            raise HTTPException(status_code=400, detail=f"未知 day_type: {', '.join(invalid)}")

    service = HolidayService(session)
    return service.get_days(
        start_date=start,
        end_date=end,
        day_types=parsed_day_types,
        holiday_type=HolidayCalendarType.CN_LEGAL.value,
    )
