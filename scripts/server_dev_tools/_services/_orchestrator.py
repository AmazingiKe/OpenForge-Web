"""
职责: 并发启动/停止指定服务集, 统一处理生命周期
场景: dev_kitool start/stop/restart 子命令的执行核心
可替换性: 服务清单集中在 SERVICES_REGISTRY (本模块顶部), 增删服务零侵入
"""
from __future__ import annotations

import signal
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Callable, Optional

from .base import BaseService, RunMode
from .client_vite import ClientViteService
from .forge_api import ForgeAPIService
from .wecom import WeComService

# 项目根目录 (forge_web/)
ROOT: Path = Path(__file__).resolve().parents[3]
LOG_DIR: Path = Path(__file__).resolve().parents[1] / "logs"

# 主循环轮询子进程存活的间隔 (秒)
HEALTH_CHECK_INTERVAL_SECONDS: float = 2.0

# 全部已注册服务: {service_name: ServiceClass}
# CLI 用它来识别 --service 参数, 也用它做服务名自动补全
SERVICES_REGISTRY: dict[str, type[BaseService]] = {
    ForgeAPIService.name: ForgeAPIService,
    WeComService.name: WeComService,
    ClientViteService.name: ClientViteService,
}


def all_service_names() -> list[str]:
    """暴露给 CLI / REPL 自动补全"""
    return list(SERVICES_REGISTRY.keys())


def build_services(mode: RunMode, names: Optional[list[str]] = None) -> list[BaseService]:
    """按服务名实例化; names 为 None / 空时返回全部

    职责: 提供 CLI 选服务子集的能力
    场景: dev_kitool start forge-api / start client wecom / start (全部)
    """
    LOG_DIR.mkdir(exist_ok=True)
    selected = names or all_service_names()
    unknown = [n for n in selected if n not in SERVICES_REGISTRY]
    if unknown:
        raise ValueError(f"未知服务名: {unknown}, 可选: {all_service_names()}")
    return [SERVICES_REGISTRY[n](mode, ROOT, LOG_DIR) for n in selected]


class ServiceOrchestrator:
    """
    职责: 聚合多个 BaseService, 提供并发启动 + 优雅停机
    场景: dev_kitool start 子命令的执行体
    可替换性: 通过 build_services 选服务子集, 无需改本类
    """

    def __init__(self, services: list[BaseService]) -> None:
        if not services:
            raise ValueError("services 不能为空")
        self.services = services
        self.mode = services[0].mode

    def start_all(self) -> None:
        names = ", ".join(s.name for s in self.services)
        print(f"\n🚀 启动服务 [{names}] [模式: {self.mode.value}]\n")

        # 注册退出信号, 保证 Ctrl+C 和 NSSM 停止均可优雅退出
        signal.signal(signal.SIGINT, self._handle_exit)
        signal.signal(signal.SIGTERM, self._handle_exit)

        # 并发拉起所有服务
        with ThreadPoolExecutor(max_workers=len(self.services)) as pool:
            list(pool.map(lambda svc: svc.start(), self.services))

        print("\n✨ 全部服务已启动, 等待中... (Ctrl+C 退出)\n")

        # 主线程阻塞, 任意子进程退出则全部终止 (快速失败)
        try:
            while True:
                for svc in self.services:
                    if svc.process and svc.process.poll() is not None:
                        print(f"\n⚠️  {svc.name} 意外退出, 正在关闭其他服务...")
                        self.stop_all()
                        sys.exit(1)
                time.sleep(HEALTH_CHECK_INTERVAL_SECONDS)
        except SystemExit:
            raise

    def stop_all(self) -> None:
        print("\n🛑 正在停止所有服务...")
        for svc in self.services:
            svc.stop()

    def _handle_exit(self, signum, frame) -> None:
        self.stop_all()
        sys.exit(0)
