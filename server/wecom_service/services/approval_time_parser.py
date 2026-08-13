"""
[职责] 从审批 raw_info 解析各 sp_type 的生效时间范围
[场景] 审批同步入库时调用，以及 GET timeline 响应构造
[可替换性] 每种 sp_type 对应独立解析函数，新增类型只需追加 _parse_xxx 函数并注册到 _PARSERS
"""

import logging
from datetime import datetime
from typing import Optional, Tuple

logger = logging.getLogger("wecom_service.services.approval_time_parser")

# 时间范围结果类型别名：(start_time, end_time)
TimeRange = Tuple[Optional[datetime], Optional[datetime]]

# 解析失败的默认值
_EMPTY: TimeRange = (None, None)


def parse_approval_time_range(raw_info: dict, sp_type: int) -> TimeRange:
    """
    根据 sp_type 分派到对应解析器，返回 (start_time, end_time)。
    解析失败或未支持的类型均返回 (None, None)。
    """
    parser = _PARSERS.get(sp_type)
    if parser is None:
        return _EMPTY
    try:
        return parser(raw_info)
    except Exception as exc:
        logger.warning("解析审批时间范围失败 sp_type=%d err=%s", sp_type, exc)
        return _EMPTY


# --------------------------------------------------------------------------- #
# sp_type=1 请假解析器
# --------------------------------------------------------------------------- #
def _parse_vacation(raw_info: dict) -> TimeRange:
    """
    sp_type=1 请假：从 Vacation 控件解析开始/结束时间。
    路径：apply_data.contents[?control=="Vacation"]
           .value.vacation.attendance.date_range
           .new_begin / .new_end（秒级 Unix 时间戳）

    [注意] new_end 是半天假最后一刻（如 12:00），不是请假期的实际结束。
    应以 day_items 的最后一项为基准，结束时间为该日期的次日 00:00。
    """
    contents: list = raw_info.get("apply_data", {}).get("contents", [])

    for item in contents:
        if item.get("control") != "Vacation":
            continue

        value = item.get("value", {})
        vacation = value.get("vacation", {})
        attendance = vacation.get("attendance", {})
        date_range = attendance.get("date_range", {})

        begin_ts = date_range.get("new_begin")
        if begin_ts is None:
            logger.warning("Vacation 控件缺少 new_begin 字段")
            return _EMPTY

        start_time = datetime.fromtimestamp(int(begin_ts))

        # 优先用 day_items 的最后一天计算结束时间
        day_items = attendance.get("slice_info", {}).get("day_items", [])
        if day_items:
            last_day_ts = day_items[-1].get("daytime")
            if last_day_ts is not None:
                # 最后一天的次日 00:00 为结束时间
                end_time = datetime.fromtimestamp(int(last_day_ts) + 86400)
                return (start_time, end_time)

        # 后备方案：使用 new_end
        end_ts = date_range.get("new_end")
        if end_ts is not None:
            end_time = datetime.fromtimestamp(int(end_ts))
            return (start_time, end_time)

        logger.warning("Vacation 控件无法提取有效的结束时间")
        return _EMPTY

    logger.warning("raw_info 中未找到 Vacation 控件")
    return _EMPTY


# --------------------------------------------------------------------------- #
# sp_type 3/4/5/6 桩函数（等待真实 raw_info 样本后补充实现）
# --------------------------------------------------------------------------- #
def _parse_stub(_raw_info: dict) -> TimeRange:
    """暂未实现的类型，返回空值，不抛异常"""
    return _EMPTY


# 分派表：sp_type → 解析函数
_PARSERS = {
    1: _parse_vacation,  # 请假
    3: _parse_stub,      # 出差（待补充）
    4: _parse_stub,      # 外出（待补充）
    5: _parse_stub,      # 加班（待补充）
    6: _parse_stub,      # 调班（待补充）
}
