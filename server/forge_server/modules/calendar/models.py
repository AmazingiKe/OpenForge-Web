# Forge Calendar Module - Models
# 节假日日历表（休/班日的唯一事实源）

from datetime import datetime
from typing import Optional

from sqlalchemy import UniqueConstraint, func
from sqlmodel import Field, SQLModel

from forge_server.modules.calendar.constants import HolidayCalendarType


class HolidayDay(SQLModel, table=True):
    """节假日日历中的一天

    职责：记录某天的休/班性质（法定假当天 / 连休 / 调休补班），全系统唯一事实源
    场景：时间线裁剪节假日、（阶段二）成本计算法定假剔除、将来假日管理 UI
    可替换性：holiday_type 是扩展位，公司假/地区假走新类型值，不动表结构；
              年度数据由 seed 幂等补种，行内容可被管理端修订而不被覆盖
    """
    __tablename__ = "calendar_holiday_days"
    __table_args__ = (
        UniqueConstraint("date", "holiday_type", name="uq_calendar_holiday_days_date_type"),
    )

    id: str = Field(primary_key=True, index=True)                  # 稳定 id 如 cn_legal_20261001
    date: str = Field(nullable=False, index=True)                  # 'YYYY-MM-DD'（对齐 Project.start_date 字符串风格）
    name: str = Field(nullable=False)                              # 展示名（国庆节 / 春节调休补班）
    day_type: str = Field(nullable=False)                          # HolidayDayType 枚举值
    holiday_type: str = Field(
        default=HolidayCalendarType.CN_LEGAL.value, nullable=False, index=True
    )                                                              # 日历来源（扩展位）
    year: int = Field(nullable=False, index=True)                  # 冗余年份，按年查询/补种用
    note: Optional[str] = Field(default=None, nullable=True)
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})
