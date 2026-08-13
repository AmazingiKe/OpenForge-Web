#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
诊断 AdFlow 任务表重复数据

职责: 扫描 adflow_task 中 (project_id, tag_id, owner_user_id, start_at, end_at)
      五元组重复的任务, 输出每组的重复数 + task_id 列表, 便于人工核对
      与后续去重脚本对接.

设计原则:
  - 只读, 不写任何数据
  - 默认仅扫 is_active=true (用户实际看到的); --include-archived 加上软删行
  - 输出 JSON, 一行一组, 便于 jq 过滤 / 管道处理
  - 阈值 --min-cnt N: 仅打印重复数 >= N 的组, 默认 2

用法 (项目根目录):
  python scripts/server/forge_server/adflow/inspect_task_dupes.py
  python scripts/server/forge_server/adflow/inspect_task_dupes.py --min-cnt 3
  python scripts/server/forge_server/adflow/inspect_task_dupes.py --include-archived
  python scripts/server/forge_server/adflow/inspect_task_dupes.py --project-id <uuid>

可替换性: 五元组定义集中在 _DUPE_KEYS, 调整去重维度只改这一行
"""

import argparse
import json
import sys
from pathlib import Path
from typing import Any, List

# 接通 server/ 包路径
root = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(root / "server"))

from sqlalchemy import text  # noqa: E402

from forge_server.core.database import engine  # noqa: E402

# 去重判定维度: 这五个字段全相同即视为"同一任务的副本"
_DUPE_KEYS: List[str] = [
    "project_id",
    "tag_id",
    "owner_user_id",
    "start_at",
    "end_at",
]


def build_query(
    *,
    include_archived: bool,
    min_cnt: int,
    project_id: str | None,
) -> tuple[str, dict[str, Any]]:
    """构造 SQL: GROUP BY 五元组 + ARRAY_AGG task_id + COUNT > min_cnt"""
    where_clauses: List[str] = []
    params: dict[str, Any] = {"min_cnt": min_cnt}

    if not include_archived:
        where_clauses.append("is_active = TRUE")
    if project_id:
        where_clauses.append("project_id = :project_id")
        params["project_id"] = project_id

    where_sql = ("WHERE " + " AND ".join(where_clauses)) if where_clauses else ""
    keys_sql = ", ".join(_DUPE_KEYS)

    sql = f"""
        SELECT
            {keys_sql},
            COUNT(*)                                AS cnt,
            ARRAY_AGG(id ORDER BY row_order, id)    AS task_ids,
            ARRAY_AGG(row_order ORDER BY row_order) AS row_orders
        FROM adflow_tasks
        {where_sql}
        GROUP BY {keys_sql}
        HAVING COUNT(*) >= :min_cnt
        ORDER BY cnt DESC, project_id, tag_id
    """
    return sql, params


def main() -> int:
    parser = argparse.ArgumentParser(description="扫描 adflow_task 重复任务")
    parser.add_argument("--min-cnt", type=int, default=2, help="重复数阈值, 默认 2")
    parser.add_argument(
        "--include-archived",
        action="store_true",
        help="同时扫已归档(is_active=false)任务, 默认仅扫活动",
    )
    parser.add_argument("--project-id", type=str, default=None, help="仅扫指定项目 UUID")
    parser.add_argument(
        "--limit", type=int, default=50, help="最多输出多少组, 默认 50"
    )
    args = parser.parse_args()

    sql, params = build_query(
        include_archived=args.include_archived,
        min_cnt=args.min_cnt,
        project_id=args.project_id,
    )

    with engine.connect() as conn:
        rows = conn.execute(text(sql), params).mappings().all()

    if not rows:
        print(
            json.dumps(
                {
                    "summary": "未发现重复任务",
                    "min_cnt": args.min_cnt,
                    "include_archived": args.include_archived,
                },
                ensure_ascii=False,
            )
        )
        return 0

    # 项目维度汇总: 每个项目共几组重复 / 共多少冗余行
    project_summary: dict[str, dict[str, int]] = {}
    for r in rows:
        pid = str(r["project_id"])
        bucket = project_summary.setdefault(pid, {"groups": 0, "extra_rows": 0})
        bucket["groups"] += 1
        # extra_rows = cnt - 1 (每组保留 1 条, 其余是冗余)
        bucket["extra_rows"] += int(r["cnt"]) - 1

    print(
        json.dumps(
            {
                "summary": "发现重复任务",
                "total_groups": len(rows),
                "min_cnt": args.min_cnt,
                "include_archived": args.include_archived,
                "by_project": project_summary,
            },
            ensure_ascii=False,
        )
    )
    print("---")
    for r in rows[: args.limit]:
        record = {
            "project_id": str(r["project_id"]),
            "tag_id": str(r["tag_id"]),
            "owner_user_id": str(r["owner_user_id"]) if r["owner_user_id"] else None,
            "start_at": r["start_at"].isoformat() if r["start_at"] else None,
            "end_at": r["end_at"].isoformat() if r["end_at"] else None,
            "cnt": int(r["cnt"]),
            "task_ids": [str(x) for x in r["task_ids"]],
            "row_orders": list(r["row_orders"]),
        }
        print(json.dumps(record, ensure_ascii=False))

    if len(rows) > args.limit:
        print(f"... 还有 {len(rows) - args.limit} 组未列出 (调 --limit)")

    return 0


if __name__ == "__main__":
    sys.exit(main())
