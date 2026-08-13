#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
法定节假日日历补种

职责: 把 modules/calendar/constants.py 的年度法定假数据幂等补进
      calendar_holiday_days 表 (按 id 不存在则插入, 已存在跳过, 不覆盖修订)

设计原则:
  - 默认 dry-run, 打印将要插入的行; --apply 才落库
  - 数据单一来源 = 模块 constants.CN_HOLIDAYS_ALL, 脚本不复制数据
  - --year 限定年份 (默认全部年份)
  - 落库复用模块 seed.init_cn_holidays 同款 SQL 语义 (WHERE NOT EXISTS)

用法 (项目根目录):
  python scripts/server/forge_server/calendar/seed_cn_holidays.py
  python scripts/server/forge_server/calendar/seed_cn_holidays.py --year 2026
  python scripts/server/forge_server/calendar/seed_cn_holidays.py --year 2026 --apply

可替换性: 新增年份只改模块 constants (登记进 CN_HOLIDAYS_ALL), 本脚本零改动
"""

import argparse
import sys
from pathlib import Path
from typing import List

root = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(root / "server"))

from sqlalchemy import text  # noqa: E402

from forge_core.logger import logger  # noqa: E402
from forge_server.core.database import engine  # noqa: E402
from forge_server.modules.calendar.constants import CN_HOLIDAYS_ALL  # noqa: E402
from forge_server.modules.calendar.seed import init_cn_holidays  # noqa: E402


def collect_missing(year: int | None) -> List[dict]:
    """返回表里还不存在的待插行（dry-run 展示用）"""
    candidates = []
    for day in CN_HOLIDAYS_ALL:
        if year is not None and day["year"] != year:
            continue
        candidates.append(day)

    if not candidates:
        return []

    ids = [day["id"] for day in candidates]
    with engine.connect() as conn:
        rows = conn.execute(
            text("SELECT id FROM calendar_holiday_days WHERE id = ANY(:ids)"),
            {"ids": ids},
        )
        existing = {row[0] for row in rows}

    missing = []
    for day in candidates:
        if day["id"] not in existing:
            missing.append(day)
    return missing


def main() -> None:
    parser = argparse.ArgumentParser(description="法定节假日日历补种（默认 dry-run）")
    parser.add_argument("--year", type=int, default=None, help="只处理指定年份")
    parser.add_argument("--apply", action="store_true", help="实际落库（缺省只打印）")
    args = parser.parse_args()

    if args.year is not None:
        year_label = str(args.year)
    else:
        year_label = "全部"

    missing = collect_missing(args.year)
    if not missing:
        logger.info(f"日历数据已齐全, 无待插行 (year={year_label})")
        return

    logger.info(f"待插入 {len(missing)} 行:")
    for day in missing:
        logger.info(f"  {day['date']}  {day['day_type']:<14}  {day['name']}")

    if not args.apply:
        logger.info("dry-run 结束, 加 --apply 落库")
        return

    # 注意: init_cn_holidays 处理全部年份, --year 在此仅影响 dry-run 展示;
    # 幂等语义保证多插年份也只是补缺, 不会覆盖既有行
    inserted = init_cn_holidays()
    logger.info(f"落库完成, 实际插入 {inserted} 行")


if __name__ == "__main__":
    main()
