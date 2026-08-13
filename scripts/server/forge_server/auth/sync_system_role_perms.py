#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
同步 is_system=true 角色的权限映射到 seed._ROLE_PERMISSIONS

职责: seed.py 是追加式 (ON CONFLICT DO NOTHING), 无法删除"曾经分配过但现已
从配置中移除"的权限. 本脚本一次性扫平差异.

设计原则:
  - 仅作用于 is_system=true 的内置角色; 管理员自建角色一律不动
  - 仅同步 _ROLE_PERMISSIONS 中显式列出的角色; 未列出的角色不动
  - 对每个目标角色: DELETE 配置外的 role_permissions, INSERT 配置内缺失的
  - 默认 dry-run, 输出差异; --apply 才落库
  - 单事务, 任意失败整体回滚

用法 (项目根目录):
  python scripts/server/forge_server/auth/sync_system_role_perms.py
  python scripts/server/forge_server/auth/sync_system_role_perms.py --apply

可替换性: 角色集合 / 配置源全部来自 seed._ROLE_PERMISSIONS,
  本脚本无业务字符串硬编码.
"""

import argparse
import sys
from pathlib import Path

# 接通 server/ 包路径
root = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(root / "server"))

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine
from forge_server.modules.auth.seed import _ROLE_PERMISSIONS


def run_sync(*, apply: bool) -> int:
    mode = "[APPLY]" if apply else "[DRY-RUN]"
    print(f"\n{mode} ============================================================")
    print(f"  Sync is_system roles -> seed._ROLE_PERMISSIONS")
    print(f"============================================================")

    total_add = 0
    total_remove = 0

    with engine.begin() as conn:
        # 1. 加载全部权限 code -> id
        perm_id_by_code = {
            row[1]: row[0]
            for row in conn.execute(text("SELECT id, code FROM permissions")).all()
        }
        all_perm_ids = set(perm_id_by_code.values())

        # 2. 加载 is_system 角色 code -> id
        sys_roles = {
            row[1]: row[0]
            for row in conn.execute(
                text(
                    "SELECT id, code FROM role_authorities "
                    "WHERE is_system = TRUE AND code IS NOT NULL"
                )
            ).all()
        }

        # 3. 逐角色对账
        for role_code, target_perm_codes in _ROLE_PERMISSIONS.items():
            role_id = sys_roles.get(role_code)
            if not role_id:
                print(f"  [skip] 角色 {role_code} 不存在或非 is_system, 跳过")
                continue

            # 期望的 permission_id 集合
            if target_perm_codes == ["*"]:
                target_ids = all_perm_ids
            else:
                target_ids = {
                    perm_id_by_code[pc]
                    for pc in target_perm_codes
                    if pc in perm_id_by_code
                }

            # 当前 DB 的 permission_id 集合
            current_ids = {
                row[0]
                for row in conn.execute(
                    text(
                        "SELECT permission_id FROM role_permissions "
                        "WHERE role_id = :rid"
                    ),
                    {"rid": role_id},
                ).all()
            }

            to_add = target_ids - current_ids
            to_remove = current_ids - target_ids

            # 反查 code 用于打印
            code_by_id = {v: k for k, v in perm_id_by_code.items()}

            print(f"\n  [{role_code}] +{len(to_add)} / -{len(to_remove)}")
            for pid in sorted(to_add, key=lambda x: code_by_id.get(x, "")):
                print(f"    + {code_by_id.get(pid, pid)}")
            for pid in sorted(to_remove, key=lambda x: code_by_id.get(x, "")):
                print(f"    - {code_by_id.get(pid, pid)}")

            total_add += len(to_add)
            total_remove += len(to_remove)

            if not apply:
                continue

            for pid in to_add:
                conn.execute(
                    text(
                        "INSERT INTO role_permissions (role_id, permission_id) "
                        "VALUES (:rid, :pid) "
                        "ON CONFLICT (role_id, permission_id) DO NOTHING"
                    ),
                    {"rid": role_id, "pid": pid},
                )
            for pid in to_remove:
                conn.execute(
                    text(
                        "DELETE FROM role_permissions "
                        "WHERE role_id = :rid AND permission_id = :pid"
                    ),
                    {"rid": role_id, "pid": pid},
                )

    print(f"\n{mode} ============================================================")
    print(f"  汇总: 新增 {total_add} 行, 删除 {total_remove} 行")
    if not apply:
        print("  dry-run 完成. 加 --apply 真正执行.")
    else:
        print("  [OK] 同步完成. 已登录的用户需重新登录刷新权限缓存.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="同步 is_system 角色权限映射到 seed._ROLE_PERMISSIONS"
    )
    parser.add_argument(
        "--apply", action="store_true",
        help="实际写库. 不加只 dry-run.",
    )
    args = parser.parse_args()
    logger.info("sync_system_role_perms 启动: apply=%s", args.apply)
    return run_sync(apply=args.apply)


if __name__ == "__main__":
    raise SystemExit(main())
