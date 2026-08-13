# Forge Flow Module - Time Granularity
# 时间颗粒度槽位制（唯一实现，ADR-0014；与前端 client/src/shared/time 互为镜像）
#
# 三层模型：颗粒度(每天 2 槽) → 时间单元(日期, 槽位) → 时间段(单元闭区间)
# 时刻只是单元的存储暗号，业务与计算只见 (date, slot) 与单元计数；
# 暗号表（UTC）：起 = 00:00:00.000 / 12:00:00.000，止 = 11:59:59.999 / 23:59:59.999
# 口径 A 锁定：1 槽恒等 0.5 天，工期 = 单元数 / SLOTS_PER_DAY

from datetime import date, datetime, time, timedelta, timezone
from typing import Tuple

SLOTS_PER_DAY = 2

# 标准暗号表：槽位 → 起/止时刻（与前端 codec 的 START_CODES/END_CODES 一一对应）
SLOT_START_TIMES: Tuple[time, ...] = (
    time(0, 0, 0, 0),
    time(12, 0, 0, 0),
)
SLOT_END_TIMES: Tuple[time, ...] = (
    time(11, 59, 59, 999000),
    time(23, 59, 59, 999000),
)


def _to_naive_utc(dt: datetime) -> datetime:
    """统一为 naive UTC：暗号按 UTC 墙钟判读，aware 输入先转 UTC 再去时区"""
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def decode_span_start(dt: datetime) -> Tuple[date, int]:
    """解码起点：小时 ∈ [0,12) = 槽 0，[12,24) = 槽 1（兼容历史本地无 Z 编码）"""
    naive = _to_naive_utc(dt)
    if naive.hour < 12:
        slot = 0
    else:
        slot = 1
    return naive.date(), slot


def decode_span_end(dt: datetime) -> Tuple[date, int]:
    """
    解码止点（闭区间：返回最后一个被包含的单元），容忍历史编码：
    - 11:xx（标准 AM 止）→ 当日槽 0
    - 23:xx（标准 PM 止）→ 当日槽 1
    - 12:xx（历史正午排他边界）→ 当日槽 0
    - 00:xx（历史午夜排他边界）→ 前一日槽 1（午夜不含当日任何内容，不发明工时）
    """
    naive = _to_naive_utc(dt)
    if 12 <= naive.hour < 23:
        return naive.date(), 0
    if naive.hour >= 23:
        return naive.date(), 1
    if naive.hour >= 1:
        return naive.date(), 0
    return naive.date() - timedelta(days=1), 1


def encode_span_start(d: date, slot: int) -> datetime:
    return datetime.combine(d, SLOT_START_TIMES[slot])


def encode_span_end(d: date, slot: int) -> datetime:
    return datetime.combine(d, SLOT_END_TIMES[slot])


def unit_index(d: date, slot: int) -> int:
    """全局单元序号 = 天序号 × 每日槽数 + 槽位"""
    return d.toordinal() * SLOTS_PER_DAY + slot


def point_from_unit_index(index: int) -> Tuple[date, int]:
    """unit_index 的逆运算"""
    day_ordinal, slot = divmod(index, SLOTS_PER_DAY)
    return date.fromordinal(day_ordinal), slot


def span_units(start_at: datetime, end_at: datetime) -> int:
    """闭区间单元数：起止单元都含；止早于起视为空段返回 0"""
    start_day, start_slot = decode_span_start(start_at)
    end_day, end_slot = decode_span_end(end_at)
    count = unit_index(end_day, end_slot) - unit_index(start_day, start_slot) + 1
    if count < 0:
        return 0
    return count


def span_days(start_at: datetime, end_at: datetime) -> float:
    """自然日工期（天）= 单元数 × 0.5"""
    return span_units(start_at, end_at) / SLOTS_PER_DAY


def is_on_grid_start(dt: datetime) -> bool:
    return _to_naive_utc(dt).time() in SLOT_START_TIMES


def is_on_grid_end(dt: datetime) -> bool:
    return _to_naive_utc(dt).time() in SLOT_END_TIMES


def validate_span_grid(start_at: datetime, end_at: datetime) -> None:
    """
    写入校验（快速失败）：时刻必须落在标准暗号网格上，且止点单元不早于起点单元。
    校验失败抛 ValueError，由 schema 层转为 422。
    """
    if not is_on_grid_start(start_at):
        raise ValueError(
            f"start_at 不在半天网格上（合法 UTC 时刻：00:00:00.000 / 12:00:00.000）：{start_at.isoformat()}"
        )
    if not is_on_grid_end(end_at):
        raise ValueError(
            f"end_at 不在半天网格上（合法 UTC 时刻：11:59:59.999 / 23:59:59.999）：{end_at.isoformat()}"
        )
    if span_units(start_at, end_at) < 1:
        raise ValueError(
            f"时间段为空：止点单元早于起点单元（start_at={start_at.isoformat()}, end_at={end_at.isoformat()}）"
        )
