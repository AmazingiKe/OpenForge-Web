#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
AdFlow 任务表去重（软删）

职责: 对 (project_id, tag_id, owner_user_id, start_at, end_at) 五元组重复的
      活动任务, 每组保留 task_id 字典序最小的一条 (= 最早创建那条),
      其余改 is_active=false (符合 PSQL 零删除铁律, 不丢数据可追溯)

设计原则:
  - 默认 dry-run, 打印将要软删的 task_id 数; --apply 才落库
  - 单事务, 任意异常整体回滚
  - --project-id 限定范围 (默认全库扫描)
  - 仅作用于 is_active=true 的行; 已软删的不动
  - 不动 tags / projects / markers; 只动 adflow_tasks

用法 (项目根目录):
  python scripts/server/forge_server/adflow/dedupe_tasks.py
  python scripts/server/forge_server/adflow/dedupe_tasks.py --project-id demo_1
  python scripts/server/forge_server/adflow/dedupe_tasks.py --project-id demo_1 --apply

可替换性: 五元组维度集中在 _DUPE_KEYS;
  保留规则集中在 _KEEP_ORDER_SQL (现为 task_id ASC, 改成 created_at ASC 即可换策略)
"""

import argparse
import sys
from pathlib import Path
from typing import Any, List

root = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(root / "server"))

from sqlalchemy import text  # noqa: E402

from forge_core.logger import logger  # noqa: E402
from forge_server.core.database import engine  # noqa: E402

_DUPE_KEYS: List[str] = [
    "project_id",
    "tag_id",
    "owner_user_id",
    "start_at",
    "end_at",
]

# 每组保留哪条: row_order 优先 (越小越靠前), 再按 id 字典序兜底
_KEEP_ORDER_SQL = "row_order ASC, id ASC"


def collect_archive_ids(
    *,
    project_id: str | None,
) -> List[str]:
    """返回所有应被软删的 task_id (每组保留首选, 其余进队列)"""
    where_clauses = ["is_active = TRUE"]
    params: dict[str, Any] = {}
    if project_id:
        where_clauses.append("project_id = :project_id")
        params["project_id"] = project_id
    where_sql = " AND ".join(where_clauses)
    keys_sql = ", ".join(_DUPE_KEYS)

    # 用窗口函数: 每组按 keep_order 编号, rn>1 的是冗余
    sql = f"""
        SELECT id
        FROM (
            SELECT
                id,
                ROW_NUMBER() OVER (
                    PARTITION BY {keys_sql}
                    ORDER BY {_KEEP_ORDER_SQL}
                ) AS rn
            FROM adflow_tasks
            WHERE {where_sql}
        ) ranked
        WHERE rn > 1
        ORDER BY id
    """
    with engine.connect() as conn:
        rows = conn.execute(text(sql), params).all()
    return [str(r[0]) for r in rows]


def archive_tasks(task_ids: List[str]) -> int:
    """批量软删: is_active=false; 单事务"""
    if not task_ids:
        return 0
    with engine.begin() as conn:
        result = conn.execute(
            text(
                """
                UPDATE adflow_tasks
                SET is_active = FALSE
                WHERE id = ANY(:ids) AND is_active = TRUE
                """
            ),
            {"ids": task_ids},
        )
        return result.rowcount or 0


def main() -> int:
    parser = argparse.ArgumentParser(description="AdFlow 任务表去重 (软删冗余副本)")
    parser.add_argument("--project-id", type=str, default=None, help="仅去重指定项目")
    parser.add_argument(
        "--apply",
        action="store_true",
        help="实际落库; 不加默认 dry-run 仅打印",
    )
    parser.add_argument(
        "--show-ids",
        action="store_true",
        help="dry-run 模式下打印所有受影响 task_id (默认只显示数量)",
    )
    args = parser.parse_args()

    mode = "[APPLY]" if args.apply else "[DRY-RUN]"
    scope = f"project_id={args.project_id}" if args.project_id else "全库"
    logger.info(f"{mode} AdFlow 任务去重 (范围: {scope})")

    archive_ids = collect_archive_ids(project_id=args.project_id)
    total = len(archive_ids)

    if total == 0:
        logger.info(f"{mode} 未发现重复任务, 无需处理")
        return 0

    logger.info(f"{mode} 待软删任务数: {total}")
    if args.show_ids or not args.apply:
        # dry-run 默认打印前 20 条样本, --show-ids 全打
        preview = archive_ids if args.show_ids else archive_ids[:20]
        for tid in preview:
            logger.info(f"  - {tid}")
        if not args.show_ids and total > 20:
            logger.info(f"  ... 还有 {total - 20} 条 (加 --show-ids 全部打印)")

    if not args.apply:
        logger.info(f"{mode} 未落库; 加 --apply 执行真实软删")
        return 0

    affected = archive_tasks(archive_ids)
    logger.info(f"{mode} 已软删 {affected} 行 (is_active=false)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
