#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Bootstrap 既有 users 为可登录账号

职责: 遍历 users 表, 给每人补 email (优先用已有, 缺省走拼音生成) + 默认
角色, 但**不**创建 password credential — 用户首次登录会走 setup-password
分支自助设密.

设计原则:
  - 不创建新 User: 已有 UUID 已被 work_units / projects 引用, 严禁新建
  - 不写密码: 留空 = 安全, 用户首次登录自助设密 (一次性 token 防抢占)
  - 幂等: 反复跑同一脚本只补缺, 不重复写
  - 邮箱冲突: 拼音重复时加数字后缀 (zhangwei → zhangwei2 → zhangwei3)

用法 (在项目根目录跑):
  python scripts/bootstrap_users.py --dry-run
  python scripts/bootstrap_users.py
  python scripts/bootstrap_users.py --admin admin@example.com
  python scripts/bootstrap_users.py --admin a@x.com --admin b@y.com

输出: stdout 表格 + outputs/bootstrap_users_<ts>.csv 给运维存档

可替换性: pinyin lib 通过 _to_pinyin() 隔离, 替换为 itertools / 第三方
也只改一处. 邮箱域名 / 默认角色都通过常量定义, 集中可调.
"""

import argparse
import csv
import os
import sys
from datetime import datetime
from pathlib import Path
from typing import Optional

# 加入 server/ 到 sys.path, 让脚本能 import forge_server.*
# 与 scripts/refresh_wecom_token.py 保持同一约定
root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "server"))

from pypinyin import lazy_pinyin, Style
from sqlmodel import Session, select

from forge_core.logger import logger
from forge_server.core.database import engine
from forge_server.modules.auth import service as auth_service
from forge_server.modules.auth.service import AuthError
from forge_server.modules.organization.models import User


# ============================================================
# 常量
# ============================================================

EMAIL_DOMAIN = "forge.com"
DEFAULT_ROLE = "ARTIST"
ADMIN_ROLE = "SUPER_ADMIN"


# ============================================================
# 邮箱生成
# ============================================================


def _to_pinyin(name: str) -> str:
    """中文姓名 → 拼音小写无声调拼接 (e.g. '何皓' → 'hehao')"""
    parts = lazy_pinyin(name, style=Style.NORMAL)
    joined = "".join(p.strip().lower() for p in parts if p.strip())
    # 只保留 a-z 0-9, 防奇怪字符 (英文名 / 数字混合 / 标点等)
    safe = "".join(c for c in joined if c.isalnum())
    return safe


def _pick_email_candidate(name: str, taken: set[str]) -> Optional[str]:
    """
    生成不冲突的邮箱: pinyin@forge.com, 冲突时加数字后缀

    返回 None 表示名字无法生成拼音 (例如全部非中文非英文字符)
    """
    base = _to_pinyin(name)
    if not base:
        return None
    candidate = f"{base}@{EMAIL_DOMAIN}"
    if candidate not in taken:
        return candidate
    # 冲突: 加后缀
    suffix = 2
    while True:
        candidate = f"{base}{suffix}@{EMAIL_DOMAIN}"
        if candidate not in taken:
            return candidate
        suffix += 1


# ============================================================
# 主流程
# ============================================================


def run_bootstrap(*, dry_run: bool, admin_emails: list[str]) -> dict:
    """
    返回统计 dict: {processed, attached, skipped, conflicts, admins, rows}
    """
    admin_set = {e.strip().lower() for e in admin_emails if e.strip()}

    stats = {
        "processed": 0,
        "attached": 0,        # 本次新挂邮箱 + 角色
        "already_done": 0,    # 之前已挂过, 本次只确认
        "skipped": [],        # [{user_id, name, reason}]
        "conflicts": [],      # 冲突邮箱情况记录
        "admins": [],         # 实际命中的 admin user_id
        "rows": [],           # 输出表格行
    }

    with Session(engine) as session:
        users = list(session.exec(select(User)).all())
        # 已占用的 email (含本次将分配的) → 防自创冲突
        taken_emails: set[str] = {
            u.email.lower() for u in users if u.email
        }

        for u in users:
            stats["processed"] += 1

            if not u.name or not u.name.strip():
                stats["skipped"].append({
                    "user_id": u.id, "name": "(空)", "reason": "无姓名",
                })
                continue

            # 1. 决定邮箱
            current_email = (u.email or "").strip().lower()
            if current_email:
                target_email = current_email
                email_source = "existing"
            else:
                candidate = _pick_email_candidate(u.name, taken_emails)
                if not candidate:
                    stats["skipped"].append({
                        "user_id": u.id, "name": u.name,
                        "reason": "拼音生成失败",
                    })
                    continue
                target_email = candidate
                taken_emails.add(candidate)
                email_source = "generated"

            # 2. 决定角色
            role = ADMIN_ROLE if target_email in admin_set else DEFAULT_ROLE

            row = {
                "user_id": u.id,
                "name": u.name,
                "email": target_email,
                "email_source": email_source,
                "role": role,
            }
            stats["rows"].append(row)

            if role == ADMIN_ROLE:
                stats["admins"].append(u.id)

            # 3. 写入 (dry_run 跳过)
            if dry_run:
                continue
            try:
                auth_service.bootstrap_attach_email_and_role(
                    session,
                    u.id,
                    email=target_email,
                    role_code=role,
                )
                stats["attached"] += 1
            except AuthError as e:
                if e.code == "EMAIL_EXISTS":
                    stats["conflicts"].append({
                        "user_id": u.id, "name": u.name,
                        "email": target_email, "detail": e.message,
                    })
                else:
                    stats["skipped"].append({
                        "user_id": u.id, "name": u.name,
                        "reason": f"{e.code}: {e.message}",
                    })

    return stats


# ============================================================
# 输出
# ============================================================


def print_summary(stats: dict, *, dry_run: bool) -> None:
    mode = "[DRY-RUN]" if dry_run else "[APPLY]"
    print(f"\n{mode} ============================================================")
    print(f"  扫描用户: {stats['processed']}")
    print(f"  本次处理: {stats['attached']} (已升级为可登录账号)")
    print(f"  跳过: {len(stats['skipped'])}")
    print(f"  冲突: {len(stats['conflicts'])}")
    print(f"  管理员: {len(stats['admins'])}")
    print(f"============================================================\n")

    if stats["rows"]:
        print(f"{'NAME':<12} {'EMAIL':<40} {'ROLE':<14} {'SRC'}")
        print("-" * 80)
        for r in stats["rows"]:
            print(f"{r['name']:<12} {r['email']:<40} {r['role']:<14} {r['email_source']}")

    if stats["skipped"]:
        print("\n[SKIPPED]")
        for s in stats["skipped"]:
            print(f"  - {s['name']} ({s['user_id']}): {s['reason']}")

    if stats["conflicts"]:
        print("\n[CONFLICTS]")
        for c in stats["conflicts"]:
            print(f"  - {c['name']} -> {c['email']}: {c['detail']}")


def write_csv(stats: dict, out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    path = out_dir / f"bootstrap_users_{ts}.csv"
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(
            f, fieldnames=["user_id", "name", "email", "email_source", "role"]
        )
        writer.writeheader()
        for r in stats["rows"]:
            writer.writerow(r)
    return path


# ============================================================
# CLI
# ============================================================


def main() -> int:
    parser = argparse.ArgumentParser(
        description="给 users 表既有用户批量挂邮箱 + 角色 (不建密码, 由用户首次登录自助设密)"
    )
    parser.add_argument(
        "--dry-run", action="store_true",
        help="只打印, 不写库",
    )
    parser.add_argument(
        "--admin", action="append", default=[],
        help="该邮箱命中时挂 SUPER_ADMIN 角色 (可多次指定)",
    )
    parser.add_argument(
        "--csv-out", default="outputs",
        help="CSV 输出目录, 默认 outputs/ (相对当前工作目录)",
    )
    args = parser.parse_args()

    logger.info(
        "bootstrap_users 启动: dry_run=%s, admin_emails=%s",
        args.dry_run, args.admin,
    )

    stats = run_bootstrap(dry_run=args.dry_run, admin_emails=args.admin)
    print_summary(stats, dry_run=args.dry_run)

    if stats["rows"]:
        out_root = Path(args.csv_out)
        if not out_root.is_absolute():
            out_root = Path(os.getcwd()) / out_root
        csv_path = write_csv(stats, out_root)
        print(f"\nCSV 输出: {csv_path}")

    # 有冲突或跳过都返回非 0 让 CI 注意, 但 dry_run 时一律 0
    if args.dry_run:
        return 0
    if stats["conflicts"] or stats["skipped"]:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
