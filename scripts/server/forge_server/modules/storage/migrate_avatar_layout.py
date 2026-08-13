# 头像存量迁移: 任意旧布局头像 → 当前规范 system/users/<id>/avatars/<file>
#
# 职责: 把头像物理文件搬到 avatar_key() 规范位置, 同步改 user.avatar, 清空残目录 / Thumbs.db
# 布局无关: owner 取 user.id, ts/hash 从文件名解析, 不关心源 key 长什么样
#   (兼容历史 avatars/<id>/...  与中间态 system/avatars/<shard>/<id>/...)
# 用法:
#   python migrate_avatar_layout.py            # dry-run, 只打印计划
#   python migrate_avatar_layout.py --apply    # 实际执行 (先写备份再改)
# 安全: 先 copy 新位置 → 改 DB → 再删旧文件 (全程旧 key 有效, 无 404 窗口)
#       --apply 前自动 dump 受影响行到 backup json (PSQL 数据零删除铁律)

from __future__ import annotations

import json
import shutil
import sys
import time
from pathlib import Path

from sqlmodel import Session, select

from forge_server.core.config import config
from forge_server.core.database import engine
from forge_server.modules.organization.models import User
from forge_server.modules.storage.keys import avatar_key, is_managed_key

_ROOT: Path = config.UPLOAD_ROOT


def _canonical_key(owner_id: str, old_key: str) -> str:
    # 任意旧 key → 当前 avatar_key 规范; owner 用 user.id, ts/hash 从文件名末段解析
    filename = old_key.split("/")[-1]            # <ts>_<hash>.webp
    stem = filename.rsplit(".", 1)[0]            # <ts>_<hash>
    ts_str, fingerprint = stem.split("_", 1)
    return avatar_key(owner_id, fingerprint, int(ts_str))


def _collect_targets(session: Session) -> list[tuple[str, str, str]]:
    # 返回需迁移的 (user_id, old_key, new_key); 已是规范位置的跳过
    rows = session.exec(select(User).where(User.avatar.is_not(None))).all()
    targets: list[tuple[str, str, str]] = []
    for u in rows:
        key = u.avatar
        if not is_managed_key(key):
            continue                              # 外部 network url, 不动
        new_key = _canonical_key(u.id, key)
        if key == new_key:
            continue                              # 已在规范位置
        targets.append((u.id, key, new_key))
    return targets


def _move_file(old_key: str, new_key: str) -> None:
    old_path = _ROOT / old_key
    new_path = _ROOT / new_key
    if not old_path.exists():
        print(f"  [warn] 物理文件不存在, 只改 DB: {old_path}")
        return
    new_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(old_path, new_path)              # 先 copy, 旧文件暂留
    if not new_path.exists():
        raise RuntimeError(f"复制后新文件不存在: {new_path}")


def _only_thumbs(d: Path) -> bool:
    # 目录里仅剩 Windows 残留 Thumbs.db 视为"可清空"
    entries = list(d.iterdir())
    return len(entries) == 1 and entries[0].name == "Thumbs.db"


def _cleanup_old(old_key: str) -> None:
    old_path = _ROOT / old_key
    if old_path.exists():
        old_path.unlink()                         # 删旧文件 (DB 已指新)
    # 向上逐级删空目录, 到 _ROOT 或遇非空即止 (清掉嵌套中间态如 system/avatars/<shard>/...)
    d = old_path.parent
    while d != _ROOT and d.exists():
        if _only_thumbs(d):
            (d / "Thumbs.db").unlink()
        if any(d.iterdir()):
            break                                 # 非空 (如 system/ 下还有 users/), 停
        parent = d.parent
        d.rmdir()
        d = parent


def _sweep_empty_legacy_dirs() -> None:
    # 清理 avatars/ 下的空用户目录 + 残留 Thumbs.db (删头像后遗留)
    legacy_root = _ROOT / "avatars"
    if not legacy_root.exists():
        return
    for d in list(legacy_root.iterdir()):
        if not d.is_dir():
            continue
        thumbs = d / "Thumbs.db"
        if thumbs.exists():
            thumbs.unlink()
        if not any(d.iterdir()):
            d.rmdir()
            print(f"  [clean] 清空残目录: {d}")


def main() -> None:
    apply = "--apply" in sys.argv
    mode = "APPLY" if apply else "DRY-RUN"
    print(f"=== 头像布局迁移 [{mode}] | UPLOAD_ROOT={_ROOT} ===")

    with Session(engine) as session:
        targets = _collect_targets(session)
        if not targets:
            print("无需迁移 (没有旧布局头像)")
            _sweep_empty_legacy_dirs()
            return

        print(f"待迁移 {len(targets)} 条:")
        for uid, old, new in targets:
            print(f"  {uid}\n    {old}\n    → {new}")

        if not apply:
            print("\n[dry-run] 未改动任何内容; 加 --apply 执行")
            return

        # 备份受影响行 (回滚依据)
        backup_path = Path(__file__).with_name(
            f"avatar_layout_backup_{int(time.time())}.json"
        )
        backup_path.write_text(
            json.dumps([{"id": u, "old_avatar": o} for u, o, _ in targets], ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        print(f"\n已写备份: {backup_path}")

        for uid, old, new in targets:
            print(f"迁移 {uid} ...")
            _move_file(old, new)                  # 1. copy 到新位置
            user = session.get(User, uid)
            user.avatar = new                     # 2. 改 DB 指新 key
            session.add(user)
            session.commit()
            _cleanup_old(old)                     # 3. 删旧文件 + 空目录
            print("  [ok] 完成")

        _sweep_empty_legacy_dirs()
        print("\n全部迁移完成")


if __name__ == "__main__":
    main()
