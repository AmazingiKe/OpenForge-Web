#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
迁移 permissions / role_authorities 的旧版 ID (perm_xxx / role_xxx) 至 UUID

职责: 把 seed 早期约定的小写下划线 ID 全量替换为 uuid4, 同步更新所有外键引用,
保持业务语义 (code) 完全不变.

设计原则:
  - 只动主键格式, 不动业务 code; 业务代码 (require_permission / get_user_permissions)
    全靠 code, 迁移对业务零感知
  - 仅迁移非 UUID 的旧 ID; 已是 UUID 的记录原样保留 (幂等)
  - 单事务: DROP FK -> UPDATE -> RECREATE FK, 任何一步失败整体回滚
  - 默认 dry-run, 输出映射表; 需 --apply 才落库

用法 (项目根目录):
  python scripts/server/forge_server/auth/migrate_role_perm_ids_to_uuid.py            # dry-run
  python scripts/server/forge_server/auth/migrate_role_perm_ids_to_uuid.py --apply    # 实际执行

前置:
  - pg_dump 备份 permissions / role_authorities / role_permissions / user_role_assignments
  - 建议停服执行 (迁移期间短暂 FK 不存在 + 主键变更, 并发写有风险)

可替换性: FK 列表集中在 _FK_DEFS, 后续若新增引用表只需追加条目.
"""

import argparse
import sys
import uuid
from pathlib import Path

# 接通 server/ 包路径
root = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(root / "server"))

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine


# ============================================================
# 外键定义 (table, column, ref_table, ref_column, constraint_name)
# 探测自 information_schema, 集中维护
# ============================================================

_FK_DEFS: list[tuple[str, str, str, str, str]] = [
    ("role_permissions", "permission_id", "permissions", "id",
     "role_permissions_permission_id_fkey"),
    ("role_permissions", "role_id", "role_authorities", "id",
     "role_permissions_role_id_fkey"),
    ("user_role_assignments", "role_id", "role_authorities", "id",
     "user_role_assignments_role_id_fkey"),
]


def _is_uuid(s: str) -> bool:
    """是否标准 UUID 字符串"""
    if not s:
        return False
    try:
        uuid.UUID(s)
        return True
    except (ValueError, TypeError, AttributeError):
        return False


def _build_mapping(conn, table: str) -> dict[str, str]:
    """扫表, 给非 UUID 的 id 分配新 UUID"""
    rows = conn.execute(text(f"SELECT id FROM {table}")).all()
    mapping: dict[str, str] = {}
    for (old_id,) in rows:
        if not _is_uuid(old_id):
            mapping[old_id] = str(uuid.uuid4())
    return mapping


def _print_mapping(label: str, mapping: dict[str, str]) -> None:
    print(f"\n  [{label}] 待迁移 {len(mapping)} 行")
    for old, new in list(mapping.items())[:20]:
        print(f"    {old:40s} -> {new}")
    if len(mapping) > 20:
        print(f"    ... ({len(mapping) - 20} more)")


def run_migration(*, apply: bool) -> int:
    """
    主流程. 返回 0 = 成功 / 1 = 失败.
    apply=False 仅 SELECT + 打印, 不写任何表.
    """
    mode = "[APPLY]" if apply else "[DRY-RUN]"
    print(f"\n{mode} ============================================================")
    print(f"  Migrate role_authorities / permissions IDs -> UUID")
    print(f"============================================================")

    with engine.begin() as conn:
        # 1. 计算映射
        perm_map = _build_mapping(conn, "permissions")
        role_map = _build_mapping(conn, "role_authorities")

        _print_mapping("permissions", perm_map)
        _print_mapping("role_authorities", role_map)

        if not perm_map and not role_map:
            print("\n  [OK] 没有非 UUID 的 ID, 无需迁移")
            return 0

        if not apply:
            print(f"\n{mode} ============================================================")
            print("  dry-run 完成. 加 --apply 真正执行.")
            return 0

        # 2. 暂时移除 FK 约束 (PostgreSQL 不支持 ON UPDATE CASCADE 默认行为)
        print("\n  [step] DROP 3 个 FK 约束 ...")
        for table, _col, _rt, _rc, cname in _FK_DEFS:
            conn.execute(
                text(f"ALTER TABLE {table} DROP CONSTRAINT IF EXISTS {cname}")
            )

        # 3. 更新引用表的外键列 (子表先, 但因为 FK 已 drop, 顺序可任意)
        print("  [step] UPDATE role_permissions / user_role_assignments 引用 ...")
        rp_perm = 0
        rp_role = 0
        ura_role = 0
        for old, new in perm_map.items():
            r = conn.execute(
                text("UPDATE role_permissions SET permission_id = :n "
                     "WHERE permission_id = :o"),
                {"n": new, "o": old},
            )
            rp_perm += r.rowcount or 0
        for old, new in role_map.items():
            r = conn.execute(
                text("UPDATE role_permissions SET role_id = :n "
                     "WHERE role_id = :o"),
                {"n": new, "o": old},
            )
            rp_role += r.rowcount or 0
            r = conn.execute(
                text("UPDATE user_role_assignments SET role_id = :n "
                     "WHERE role_id = :o"),
                {"n": new, "o": old},
            )
            ura_role += r.rowcount or 0
        print(f"    role_permissions.permission_id 更新 {rp_perm} 行")
        print(f"    role_permissions.role_id       更新 {rp_role} 行")
        print(f"    user_role_assignments.role_id  更新 {ura_role} 行")

        # 4. 更新主表 PK
        print("  [step] UPDATE permissions.id / role_authorities.id ...")
        perm_pk = 0
        role_pk = 0
        for old, new in perm_map.items():
            r = conn.execute(
                text("UPDATE permissions SET id = :n WHERE id = :o"),
                {"n": new, "o": old},
            )
            perm_pk += r.rowcount or 0
        for old, new in role_map.items():
            r = conn.execute(
                text("UPDATE role_authorities SET id = :n WHERE id = :o"),
                {"n": new, "o": old},
            )
            role_pk += r.rowcount or 0
        print(f"    permissions.id      更新 {perm_pk} 行")
        print(f"    role_authorities.id 更新 {role_pk} 行")

        # 5. 重建 FK
        print("  [step] RECREATE 3 个 FK 约束 ...")
        for table, col, rt, rc, cname in _FK_DEFS:
            conn.execute(
                text(
                    f"ALTER TABLE {table} ADD CONSTRAINT {cname} "
                    f"FOREIGN KEY ({col}) REFERENCES {rt}({rc})"
                )
            )

    # 6. 事后校验
    with engine.connect() as conn:
        for table in ("permissions", "role_authorities"):
            bad = conn.execute(
                text(
                    f"SELECT COUNT(*) FROM {table} WHERE id !~ "
                    "'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'"
                )
            ).scalar()
            print(f"  [verify] {table} 仍含非 UUID: {bad}")
            if bad:
                logger.error("校验失败: %s 仍含 %d 条非 UUID id", table, bad)
                return 1

    print(f"\n{mode} ============================================================")
    print("  [OK] 迁移完成. 业务 code 全程未变, 重启服务即可继续使用.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="迁移 permissions / role_authorities 旧 ID 为 UUID"
    )
    parser.add_argument(
        "--apply", action="store_true",
        help="实际写库. 不加只 dry-run.",
    )
    args = parser.parse_args()

    logger.info("migrate_role_perm_ids_to_uuid 启动: apply=%s", args.apply)
    return run_migration(apply=args.apply)


if __name__ == "__main__":
    raise SystemExit(main())
