# Forge Calendar Module - Service
# 节假日日历查询服务

from typing import List, Optional

from sqlmodel import Session, select

from forge_server.modules.calendar.constants import HolidayCalendarType
from forge_server.modules.calendar.models import HolidayDay


class HolidayService:
    """节假日日历查询

    职责：按日期区间/日类型过滤返回日历行，读端唯一入口
    场景：节假日列表 API；将来成本计算法定假剔除复用
    可替换性：写端（管理 UI 的 CRUD）将来独立加方法，不影响读端契约
    """

    def __init__(self, session: Session):
        self.session = session

    def get_days(
        self,
        start_date: str,
        end_date: str,
        day_types: Optional[List[str]] = None,
        holiday_type: str = HolidayCalendarType.CN_LEGAL.value,
    ) -> List[HolidayDay]:
        """查询 [start_date, end_date] 闭区间内的日历行（'YYYY-MM-DD' 字符串比较）"""
        query = (
            select(HolidayDay)
            .where(HolidayDay.is_active == True)
            .where(HolidayDay.holiday_type == holiday_type)
            .where(HolidayDay.date >= start_date)
            .where(HolidayDay.date <= end_date)
        )
        if day_types:
            query = query.where(HolidayDay.day_type.in_(day_types))
        query = query.order_by(HolidayDay.date)
        return list(self.session.exec(query).all())
