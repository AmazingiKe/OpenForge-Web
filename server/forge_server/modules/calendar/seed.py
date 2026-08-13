# Forge Calendar Module - Seed
# 法定节假日年度数据 upsert（启动时调用一次）
# 职责：保证 CN_HOLIDAYS_ALL 的日历行始终存在（缺什么补什么，不覆盖）
# 场景：main.py 启动钩子；scripts/.../seed_cn_holidays.py 手动补种复用
# 可替换性：将来假日管理 UI 上线后，本 seed 仍只负责法定假基线，不碰用户修订

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine
from forge_server.modules.calendar.constants import CN_HOLIDAYS_ALL, HolidayCalendarType


def init_cn_holidays() -> int:
    """upsert 法定节假日日历（按 id 不存在则插入，已存在则跳过）

    幂等语义：重复执行零副作用；新增年份数据下次启动自动补齐；
    不会覆盖管理端对 name/note/is_active 的修订。
    返回本次实际插入的行数。
    """
    inserted = 0
    with engine.begin() as conn:
        for day in CN_HOLIDAYS_ALL:
            result = conn.execute(
                text(
                    """
                    INSERT INTO calendar_holiday_days
                        (id, date, name, day_type, holiday_type, year, is_active)
                    SELECT
                        :id, :date, :name, :day_type, :holiday_type, :year, TRUE
                    WHERE NOT EXISTS (
                        SELECT 1 FROM calendar_holiday_days WHERE id = :id
                    )
                    """
                ),
                {
                    "id": day["id"],
                    "date": day["date"],
                    "name": day["name"],
                    "day_type": day["day_type"],
                    "holiday_type": HolidayCalendarType.CN_LEGAL.value,
                    "year": day["year"],
                },
            )
            inserted += result.rowcount
    logger.info(f"法定节假日日历初始化完成（数据 {len(CN_HOLIDAYS_ALL)} 条，本次新插 {inserted} 条）")
    return inserted
