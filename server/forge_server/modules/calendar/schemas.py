# Forge Calendar Module - Schemas
# 节假日日历 API 出入参模型

from datetime import datetime
from typing import Optional

from sqlmodel import SQLModel


class HolidayDayResponse(SQLModel):
    """节假日日历 响应模型"""
    id: str
    date: str
    name: str
    day_type: str
    holiday_type: str
    year: int
    note: Optional[str] = None
    is_active: bool = True
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
