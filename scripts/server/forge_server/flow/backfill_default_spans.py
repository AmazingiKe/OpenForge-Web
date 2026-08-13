#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
无段任务补默认排期段（存量一次性修复）

职责: 为「is_active=TRUE 且从未有过任何 work_time_link」的 work_unit
      补一条默认 TimeSpan + WorkTimeLink (created_at 起算一天),
      口径与原 get_work_units Step 5.5 读时自愈完全一致

背景: 读时自愈已前移到创建事务 (_create_one 补默认段), GET 退化为纯读;
      本脚本只负责清掉历史漏网 (从未被 GET 自愈过的存量任务)

设计原则:
  - 默认 dry-run, 打印将要补段的任务清单; --apply 才落库
  - 只 INSERT 不 UPDATE/DELETE 任何既有行 (符合 PSQL 零删除铁律)
  - 单事务, 任意异常整体回滚
  - 「从未有过 link」按全部 link 算 (含软删) —— 段全被软删是用户删除的结果, 不补
  - --project-id 限定范围 (默认全库扫描)

用法 (项目根目录):
  python scripts/server/forge_server/flow/backfill_default_spans.py
  python scripts/server/forge_server/flow/backfill_default_spans.py --project-id xxx
  python scripts/server/forge_server/flow/backfill_default_spans.py --apply

可替换性: 默认段时长集中在 _DEFAULT_SPAN_DAYS; 候选查询集中在 collect_units_without_links
"""

import argparse
import sys
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, List

root = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(root / "server"))

from sqlalchemy import text  # noqa: E402

from forge_core.logger import logger  # noqa: E402
from forge_server.core.database import engine  # noqa: E402

# 默认段时长 (天), 口径对齐原 Step 5.5 读时自愈
_DEFAULT_SPAN_DAYS = 1


def collect_units_without_links(
    *,
    project_id: str | None,
) -> List[dict[str, Any]]:
    """返回所有「活跃且从未有过任何 link」的 work_unit (含补段所需字段)"""
    where_clauses = ["w.is_active = TRUE", "l.id IS NULL"]
    params: dict[str, Any] = {}
    if project_id:
        where_clauses.append("w.project_id = :project_id")
        params["project_id"] = project_id
    where_sql = " AND ".join(where_clauses)

    # LEFT JOIN 不过滤 link.is_active: 只要有过任何 link (含软删) 就不算漏网
    sql = f"""
        SELECT w.id, w.name, w.project_id, w.created_at
        FROM work_units w
        LEFT JOIN work_time_links l ON l.work_unit_id = w.id
        WHERE {where_sql}
        ORDER BY w.id
    """
    with engine.connect() as conn:
        rows = conn.execute(text(sql), params).mappings().all()
    return [dict(row) for row in rows]


def backfill(units: List[dict[str, Any]]) -> None:
    """单事务为每个任务补 1 条 TimeSpan + 1 条 WorkTimeLink (只 INSERT)"""
    span_sql = text("""
        INSERT INTO time_spans (id, start_at, end_at, is_active)
        VALUES (:id, :start_at, :end_at, TRUE)
    """)
    link_sql = text("""
        INSERT INTO work_time_links
            (id, work_unit_id, time_span_id, is_active, is_pinned, is_hidden, version)
        VALUES (:id, :work_unit_id, :time_span_id, TRUE, FALSE, FALSE, 1)
    """)
    with engine.begin() as conn:
        for unit in units:
            if unit["created_at"]:
                start_at = unit["created_at"]
            else:
                start_at = datetime.utcnow()
            span_id = str(uuid.uuid4())
            conn.execute(span_sql, {
                "id": span_id,
                "start_at": start_at,
                "end_at": start_at + timedelta(days=_DEFAULT_SPAN_DAYS),
            })
            conn.execute(link_sql, {
                "id": str(uuid.uuid4()),
                "work_unit_id": unit["id"],
                "time_span_id": span_id,
            })


def main() -> None:
    parser = argparse.ArgumentParser(description="为从未有过排期段的任务补默认段")
    parser.add_argument("--project-id", default=None, help="限定项目范围, 默认全库")
    parser.add_argument("--apply", action="store_true", help="真正落库 (默认 dry-run)")
    args = parser.parse_args()

    units = collect_units_without_links(project_id=args.project_id)
    if not units:
        logger.info("没有需要补段的任务, 无事可做")
        return

    logger.info(f"发现 {len(units)} 个从未有过排期段的活跃任务:")
    for unit in units:
        logger.info(
            f"  unit_id={unit['id']} name={unit['name']} "
            f"project_id={unit['project_id']} created_at={unit['created_at']}"
        )

    if not args.apply:
        logger.info("dry-run 结束 (未写库); 确认清单无误后加 --apply 落库")
        return

    backfill(units)
    logger.info(f"已为 {len(units)} 个任务补默认段, 单事务提交完成")


if __name__ == "__main__":
    main()
