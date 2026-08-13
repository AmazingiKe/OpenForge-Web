"""
职责: 读取仓库根 build-info.json + VERSION, 提供后端版本/指纹的唯一获取入口
场景: core.config 暴露 APP_VERSION/BUILD_UUID; main.py 启动写库; /system/version 路由
可替换性: 文件缺失时降级到 dev 占位, 不阻断启动; 真源切到环境变量只改本文件
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional


# 仓库根 = forge_server/core/build_info.py 的上 3 级 (forge_web/)
_REPO_ROOT = Path(__file__).resolve().parents[3]
_VERSION_FILE = _REPO_ROOT / "VERSION"
_BUILD_INFO_FILE = _REPO_ROOT / "build-info.json"

# 缺失文件时的降级值 (本地开发 / CI 未跑 release_meta.build_info 的场景)
_FALLBACK_VERSION = "0.0.0-dev"
_FALLBACK_UUID = "dev-no-build-info"


@dataclass(frozen=True)
class BuildInfo:
    """单次构建的版本快照 (不可变)"""
    version: str
    build_uuid: str
    built_at: datetime
    git_commit: Optional[str]


def _read_version() -> str:
    if _VERSION_FILE.exists():
        return _VERSION_FILE.read_text(encoding="utf-8").strip()
    return _FALLBACK_VERSION


def _parse_built_at(raw: str) -> datetime:
    # ISO8601 带 Z 后缀的兼容处理
    cleaned = raw.replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(cleaned)
    except ValueError:
        return datetime.now(timezone.utc)


def load_build_info() -> BuildInfo:
    """读取 build-info.json, 缺失时返回 dev 占位"""
    if _BUILD_INFO_FILE.exists():
        data = json.loads(_BUILD_INFO_FILE.read_text(encoding="utf-8"))
        return BuildInfo(
            version=str(data.get("version") or _read_version()),
            build_uuid=str(data.get("buildUuid") or _FALLBACK_UUID),
            built_at=_parse_built_at(str(data.get("builtAt") or "")),
            git_commit=(data.get("gitCommit") or None) or None,
        )
    return BuildInfo(
        version=_read_version(),
        build_uuid=_FALLBACK_UUID,
        built_at=datetime.now(timezone.utc),
        git_commit=None,
    )


# 进程级单例: 启动加载一次, 后续直接读 (不支持热重载, 重启即可)
BUILD_INFO: BuildInfo = load_build_info()
