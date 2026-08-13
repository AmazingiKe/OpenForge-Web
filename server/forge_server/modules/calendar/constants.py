# Forge Calendar Module - Constants
# 节假日日历常量（日类型枚举、年度法定假数据）
# 职责：集中管理节假日魔法值与年度数据单一来源
# 场景：models / service / seed / 年度补种脚本共用
# 可替换性：新增年份只追加 CN_HOLIDAYS_<YEAR> 并登记进 CN_HOLIDAYS_ALL；
#           将来公司自定义假期走新的 holiday_type，不动本文件结构

import enum
from typing import List, TypedDict


class HolidayDayType(str, enum.Enum):
    """日历中一天的休/班性质"""
    PUBLIC_HOLIDAY = "PUBLIC_HOLIDAY"    # 法定节日当天
    ADJUSTED_OFF = "ADJUSTED_OFF"        # 连休/调休的休息日（含块内周末）
    MAKEUP_WORKDAY = "MAKEUP_WORKDAY"    # 调休补班的周末（要上班）


class HolidayCalendarType(str, enum.Enum):
    """日历来源类型（扩展位：将来公司假/地区假不动表结构）"""
    CN_LEGAL = "CN_LEGAL"                # 中国法定节假日（国务院通知）


class _HolidayDayDict(TypedDict):
    id: str
    date: str        # 'YYYY-MM-DD'
    name: str
    day_type: str
    year: int


def _day(date: str, name: str, day_type: HolidayDayType) -> _HolidayDayDict:
    """构造一条年度假日数据（id 由日期推导，保证稳定可幂等补种）"""
    year = int(date[0:4])
    return {
        "id": f"cn_legal_{date.replace('-', '')}",
        "date": date,
        "name": name,
        "day_type": day_type.value,
        "year": year,
    }


# 2026 年度数据：逐条对照《国务院办公厅关于2026年部分节假日安排的通知》
# （国办发明电〔2025〕7号，2025-11-04 发布）转录，禁止凭记忆增改
CN_HOLIDAYS_2026: List[_HolidayDayDict] = [
    # 元旦：1月1日至3日放假调休，共3天；1月4日（周日）上班
    _day("2026-01-01", "元旦", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-01-02", "元旦连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-01-03", "元旦连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-01-04", "元旦调休补班", HolidayDayType.MAKEUP_WORKDAY),
    # 春节：2月15日至23日放假调休，共9天；2月14日、2月28日（周六）上班
    _day("2026-02-14", "春节调休补班", HolidayDayType.MAKEUP_WORKDAY),
    _day("2026-02-15", "春节连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-02-16", "除夕", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-02-17", "春节（初一）", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-02-18", "春节（初二）", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-02-19", "春节（初三）", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-02-20", "春节连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-02-21", "春节连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-02-22", "春节连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-02-23", "春节连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-02-28", "春节调休补班", HolidayDayType.MAKEUP_WORKDAY),
    # 清明节：4月4日至6日放假，共3天
    _day("2026-04-04", "清明连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-04-05", "清明节", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-04-06", "清明连休", HolidayDayType.ADJUSTED_OFF),
    # 劳动节：5月1日至5日放假调休，共5天；5月9日（周六）上班
    _day("2026-05-01", "劳动节", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-05-02", "劳动节", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-05-03", "劳动节连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-05-04", "劳动节连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-05-05", "劳动节连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-05-09", "劳动节调休补班", HolidayDayType.MAKEUP_WORKDAY),
    # 端午节：6月19日至21日放假，共3天
    _day("2026-06-19", "端午节", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-06-20", "端午连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-06-21", "端午连休", HolidayDayType.ADJUSTED_OFF),
    # 国庆节：10月1日至7日放假调休，共7天；9月20日（周日）、10月10日（周六）上班
    _day("2026-09-20", "国庆调休补班", HolidayDayType.MAKEUP_WORKDAY),
    # 中秋节：9月25日至27日放假，共3天
    _day("2026-09-25", "中秋节", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-09-26", "中秋连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-09-27", "中秋连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-10-01", "国庆节", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-10-02", "国庆节", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-10-03", "国庆节", HolidayDayType.PUBLIC_HOLIDAY),
    _day("2026-10-04", "国庆连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-10-05", "国庆连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-10-06", "国庆连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-10-07", "国庆连休", HolidayDayType.ADJUSTED_OFF),
    _day("2026-10-10", "国庆调休补班", HolidayDayType.MAKEUP_WORKDAY),
]


# 全部年度数据汇总：seed 与脚本统一从这里取，新增年份在此登记
CN_HOLIDAYS_ALL: List[_HolidayDayDict] = [
    *CN_HOLIDAYS_2026,
]
