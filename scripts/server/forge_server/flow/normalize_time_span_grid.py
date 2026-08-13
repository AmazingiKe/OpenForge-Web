#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
time_spans 历史编码归一到半天暗号网格（存量一次性清洗，ADR-0014）

职责: 把 time_spans 表里全部行的 start_at/end_at 归一到标准半天暗号
      （起 = 00:00:00.000 / 12:00:00.000, 止 = 11:59:59.999 / 23:59:59.999, UTC）

背景: 历史上四套编码混存同一字段——
      A: UTC 半天暗号(标准)        B: 本地无时区(Timeline/裁剪, 含正午/午夜排他边界)
      C: 整天硬编码字面量          D: 止于 00:00:00 被后端"视为含当天"的补丁数据
      归一规则收口在 forge_server.modules.flow.time_granularity(decode→encode),
      与前端 shared/time codec 同一套解码容忍

设计原则:
  - 默认 dry-run, 输出分类统计 + 变更对照(含工期天数变化); --apply 才落库
  - 只 UPDATE start_at/end_at 两列, 不 DELETE 不 INSERT (符合 PSQL 零删除铁律)
  - 含软删行(is_active=FALSE)一并归一: 它们仍可能被 undo 复活, 不能留脏编码
  - 单事务, 任意异常整体回滚
  - 「止于午夜」的行存在 B(排他)/D(含当天) 两种历史语义, 解码按排他处理(不发明工时),
    这类行单独全量列出供人工复核, 复核出 D 语义行可用 --include-day 按 id 改判
  - 清洗完成后才允许给表加网格 CHECK 约束(顺序不可逆)

用法 (项目根目录):
  python scripts/server/forge_server/flow/normalize_time_span_grid.py
  python scripts/server/forge_server/flow/normalize_time_span_grid.py --verbose
  python scripts/server/forge_server/flow/normalize_time_span_grid.py --apply
  python scripts/server/forge_server/flow/normalize_time_span_grid.py --apply --include-day <span_id> ...

可替换性: 编解码规则只住 time_granularity; 本脚本只做编排与报告
"""

import argparse
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

root = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(root / "server"))

from sqlalchemy import text  # noqa: E402

from forge_core.logger import logger  # noqa: E402
from forge_server.core.database import engine  # noqa: E402
from forge_server.modules.flow.time_granularity import (  # noqa: E402
    decode_span_start,
    decode_span_end,
    encode_span_start,
    encode_span_end,
    is_on_grid_start,
    is_on_grid_end,
    span_days,
)

# dry-run 非 verbose 时变更对照的抽样上限
_SAMPLE_LIMIT = 20


def _classify_start(dt: datetime) -> str:
    """起点时刻形态分类（仅供报告，不参与归一逻辑）"""
    if is_on_grid_start(dt):
        return "standard"
    return f"legacy@{dt.time().isoformat()}"


def _classify_end(dt: datetime) -> str:
    """止点时刻形态分类；午夜止单列（B 排他 / D 含当天 历史语义二义）"""
    if is_on_grid_end(dt):
        return "standard"
    if dt.hour == 0 and dt.minute == 0 and dt.second == 0:
        return "midnight"
    return f"legacy@{dt.time().isoformat()}"


def collect_rows() -> List[Dict[str, Any]]:
    """全表拉取（含软删行——可被 undo 复活，必须一并归一）"""
    sql = """
        SELECT id, start_at, end_at, is_active
        FROM time_spans
        ORDER BY start_at, id
    """
    with engine.connect() as conn:
        rows = conn.execute(text(sql)).mappings().all()
    return [dict(row) for row in rows]


def _midnight_as_inclusive(
    row: Dict[str, Any],
    policy: str,
    include_day_ids: set,
) -> bool:
    """
    午夜止是否按「含当天」(D 语义) 归一：
    - exclusive: 一律排他（默认，不发明工时）
    - inclusive: 一律含当天（对齐旧报价单/后端补丁的 4 天口径）
    - paired:    起点也在午夜（日期对日期的整天段）→ 含当天；起点在正午等
                 （Timeline 下午段写入）→ 排他
    --include-day 单行改判在任何策略下都强制含当天
    """
    if row["id"] in include_day_ids:
        return True
    if policy == "inclusive":
        return True
    if policy == "paired":
        start: datetime = row["start_at"]
        return start.hour == 0 and start.minute == 0 and start.second == 0
    return False


def plan_changes(
    rows: List[Dict[str, Any]],
    include_day_ids: set,
    midnight_policy: str,
) -> Dict[str, Any]:
    """逐行解码→编码，产出变更计划与分类统计"""
    changes: List[Dict[str, Any]] = []
    midnight_rows: List[Dict[str, Any]] = []
    start_stats: Counter = Counter()
    end_stats: Counter = Counter()

    for row in rows:
        old_start: datetime = row["start_at"]
        old_end: datetime = row["end_at"]
        start_stats[_classify_start(old_start)] += 1
        end_kind = _classify_end(old_end)
        end_stats[end_kind] += 1

        start_day, start_slot = decode_span_start(old_start)
        end_day, end_slot = decode_span_end(old_end)

        # 午夜止的 B(排他)/D(含当天) 语义按策略裁决
        if end_kind == "midnight" and _midnight_as_inclusive(row, midnight_policy, include_day_ids):
            end_day = old_end.date()
            end_slot = 1

        new_start = encode_span_start(start_day, start_slot)
        new_end = encode_span_end(end_day, end_slot)

        # 退化保护：解码后止点早于起点（脏数据），钳回起点单元（最小 0.5 天）
        if new_end < new_start:
            end_day, end_slot = start_day, start_slot
            new_end = encode_span_end(end_day, end_slot)

        if new_start == old_start and new_end == old_end:
            continue

        change = {
            "id": row["id"],
            "is_active": row["is_active"],
            "old_start": old_start,
            "old_end": old_end,
            "new_start": new_start,
            "new_end": new_end,
            "new_days": span_days(new_start, new_end),
            "end_kind": end_kind,
        }
        changes.append(change)
        if end_kind == "midnight":
            midnight_rows.append(change)

    return {
        "changes": changes,
        "midnight_rows": midnight_rows,
        "start_stats": start_stats,
        "end_stats": end_stats,
        "total": len(rows),
    }


def report(plan: Dict[str, Any], verbose: bool) -> None:
    logger.info(f"全表 {plan['total']} 行；需归一 {len(plan['changes'])} 行")
    logger.info(f"起点形态分布: {dict(plan['start_stats'])}")
    logger.info(f"止点形态分布: {dict(plan['end_stats'])}")

    samples = plan["changes"]
    if not verbose:
        samples = samples[:_SAMPLE_LIMIT]
    for c in samples:
        logger.info(
            f"  [{c['id']}] active={c['is_active']} "
            f"{c['old_start'].isoformat()} ~ {c['old_end'].isoformat()} "
            f"-> {c['new_start'].isoformat()} ~ {c['new_end'].isoformat()} "
            f"(归一后 {c['new_days']} 天)"
        )
    if not verbose and len(plan["changes"]) > _SAMPLE_LIMIT:
        logger.info(f"  ... 其余 {len(plan['changes']) - _SAMPLE_LIMIT} 行加 --verbose 查看")

    if plan["midnight_rows"]:
        logger.info(
            f"⚠ 午夜止行共 {len(plan['midnight_rows'])} 行（B 排他 / D 含当天 语义二义），"
            f"整批策略用 --midnight-policy（推荐 paired），单行改判用 --include-day <id>："
        )
        for c in plan["midnight_rows"]:
            logger.info(
                f"  [{c['id']}] {c['old_start'].isoformat()} ~ {c['old_end'].isoformat()} "
                f"-> 止于 {c['new_end'].isoformat()} ({c['new_days']} 天)"
            )


def apply_changes(changes: List[Dict[str, Any]]) -> None:
    """单事务 UPDATE 归一（只动 start_at/end_at 两列）"""
    sql = text("""
        UPDATE time_spans
        SET start_at = :new_start, end_at = :new_end
        WHERE id = :id
    """)
    with engine.begin() as conn:
        for c in changes:
            conn.execute(sql, {
                "id": c["id"],
                "new_start": c["new_start"],
                "new_end": c["new_end"],
            })


def main() -> None:
    parser = argparse.ArgumentParser(description="time_spans 历史编码归一到半天暗号网格")
    parser.add_argument("--apply", action="store_true", help="真正落库 (默认 dry-run)")
    parser.add_argument("--verbose", action="store_true", help="dry-run 打印全部变更行")
    parser.add_argument(
        "--midnight-policy", choices=["exclusive", "inclusive", "paired"],
        default="exclusive",
        help="午夜止语义策略: exclusive=一律排他 / inclusive=一律含当天 / "
             "paired=起点也在午夜则含当天(推荐, 对齐旧报价计费口径)",
    )
    parser.add_argument(
        "--include-day", nargs="*", default=[],
        help="午夜止单行改判清单: 这些 span_id 强制按「含当天」归一",
    )
    args = parser.parse_args()

    rows = collect_rows()
    plan = plan_changes(rows, set(args.include_day), args.midnight_policy)
    report(plan, args.verbose)

    if not plan["changes"]:
        logger.info("全部行已在网格上, 无事可做")
        return

    if not args.apply:
        logger.info("dry-run 结束 (未写库); 确认对照清单无误后加 --apply 落库")
        return

    apply_changes(plan["changes"])
    logger.info(f"已归一 {len(plan['changes'])} 行, 单事务提交完成")


if __name__ == "__main__":
    main()
