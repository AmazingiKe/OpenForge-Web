"""
职责: 把前端 Vite Dev Server 包成 BaseService, 与后端服务统一编排
场景: dev_kitool start client / status / kill-port 等命令统一管理
可替换性: 端口/npm 脚本通过类属性集中, 切换 pnpm/yarn 改 NPM_BIN 候选列表
"""
from __future__ import annotations

import shutil
from pathlib import Path

from .base import BaseService, RunMode


# Vite 默认 dev 端口 (与 client/vite.config.ts server.port 对齐)
CLIENT_DEV_PORT = 25566
# Vite preview 端口
CLIENT_PREVIEW_PORT = 25565
# Windows 优先 npm.cmd, 其他平台 npm
NPM_BIN_CANDIDATES = ("npm.cmd", "npm")


def _resolve_npm() -> str:
    """定位 npm 可执行文件; 找不到直接抛, 避免 Popen 出诡异错误"""
    for candidate in NPM_BIN_CANDIDATES:
        path = shutil.which(candidate)
        if path:
            return path
    raise RuntimeError("未找到 npm, 请先安装 Node.js")


class ClientViteService(BaseService):
    """
    职责: 管理前端 Vite (dev / preview) 进程
    场景: dev_kitool 一键拉前后端
    可替换性: dev/preview 的 npm 脚本名集中在 _NPM_SCRIPT_BY_MODE
    """

    name = "client"
    port = CLIENT_DEV_PORT

    _NPM_SCRIPT_BY_MODE = {
        RunMode.DEV: "dev",
        RunMode.PREVIEW: "preview",
    }

    def __init__(self, mode: RunMode, root: Path, log_dir: Path) -> None:
        super().__init__(mode, root, log_dir)
        # preview 模式端口不同, 动态覆盖类属性
        if mode == RunMode.PREVIEW:
            self.port = CLIENT_PREVIEW_PORT

    def command(self) -> list[str]:
        script = self._NPM_SCRIPT_BY_MODE[self.mode]
        return [_resolve_npm(), "run", script]

    def cwd(self) -> Path:
        return self.root / "client"
