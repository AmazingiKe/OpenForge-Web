"""
职责: 定义服务抽象基类与运行模式枚举
场景: 被 ForgeAPIService / WeComService 等具体服务继承
可替换性: 任意新服务只需继承 BaseService 并实现 command/cwd
"""
from __future__ import annotations

import subprocess
from abc import ABC, abstractmethod
from enum import Enum
from pathlib import Path


class RunMode(Enum):
    DEV = "dev"
    PREVIEW = "preview"


class BaseService(ABC):
    # 子类必须声明服务名，用于日志标识 + CLI 引用
    name: str
    # 子类必须声明监听端口；用于 status/kill-port 等端口运维操作
    port: int

    def __init__(self, mode: RunMode, root: Path, log_dir: Path) -> None:
        self.mode = mode
        self.root = root
        self.log_dir = log_dir
        self.process: subprocess.Popen | None = None

    @abstractmethod
    def command(self) -> list[str]: ...

    @abstractmethod
    def cwd(self) -> Path: ...

    def is_running(self) -> bool:
        """当前实例是否拥有活进程 (仅本进程视角, 不查端口实际占用)"""
        return self.process is not None and self.process.poll() is None

    def start(self) -> subprocess.Popen:
        cmd = self.command()
        cwd = self.cwd()

        if self.mode == RunMode.PREVIEW:
            # preview 模式日志写文件，避免 NSSM 捕获标准流时乱码
            log_file = open(self.log_dir / f"{self.name}.log", "a", encoding="utf-8")
            stdout = log_file
            stderr = log_file
        else:
            # dev 模式直接继承终端，保留彩色输出
            stdout = None
            stderr = None

        self.process = subprocess.Popen(cmd, cwd=cwd, stdout=stdout, stderr=stderr)
        print(f"  ✅ {self.name} 已启动 (pid={self.process.pid})")
        return self.process

    def stop(self) -> None:
        if self.process and self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.process.kill()
            print(f"  🛑 {self.name} 已停止")
