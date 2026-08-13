"""
职责: 统一日志入口，替换两个服务中重复的 logging.py
场景: forge_server / wecom_service / backup_service 启动时各调用一次 setup_logging
可替换性: 底层 sink 可切换，上层调用方式不变
"""
from __future__ import annotations

import logging
import os
import socket
import sys
from typing import Any

from loguru import logger as _logger

from ._sink import DatabaseSink


class _InterceptHandler(logging.Handler):
    """将 uvicorn / sqlalchemy 等 stdlib logging 重定向到 loguru"""

    def emit(self, record: logging.LogRecord) -> None:
        try:
            level = _logger.level(record.levelname).name
        except ValueError:
            level = record.levelno  # type: ignore[assignment]

        frame, depth = sys._getframe(6), 6
        while frame and frame.f_code.co_filename == logging.__file__:
            frame = frame.f_back  # type: ignore[assignment]
            depth += 1

        _logger.opt(depth=depth, exception=record.exc_info).log(
            level, record.getMessage()
        )


# 当前进程服务名，log_service_event 使用
_SERVICE_NAME: str = ""


def setup_logging(service: str, log_level: str = "INFO") -> None:
    """
    初始化日志系统，必须在应用启动时调用一次

    Args:
        service:   服务标识符，写入 log_entries.service 字段
        log_level: 日志级别，默认 INFO
    """
    global _SERVICE_NAME
    _SERVICE_NAME = service

    _logger.remove()  # 移除 loguru 默认 handler

    # 控制台：简洁可读，dev 模式彩色
    _logger.add(
        sys.stdout,
        level=log_level,
        format=(
            "<green>{time:HH:mm:ss}</green> | "
            "<level>{level: <8}</level> | "
            "<cyan>{name}</cyan> | "
            "{message}"
        ),
        colorize=True,
    )

    # 数据库 sink：enqueue=True 在独立线程写入，不阻塞主流程
    # catch=True 保证 sink 自身出错不影响业务
    sink = DatabaseSink(service)
    _logger.add(
        sink.write,
        level=log_level,
        enqueue=True,
        catch=True,
        serialize=False,
    )

    # 拦截 uvicorn / sqlalchemy / apscheduler 的 stdlib logging
    logging.basicConfig(handlers=[_InterceptHandler()], level=0, force=True)
    for name in (
        "uvicorn",
        "uvicorn.access",
        "uvicorn.error",
        "sqlalchemy.engine",
        "apscheduler",
    ):
        log = logging.getLogger(name)
        log.handlers = [_InterceptHandler()]
        log.propagate = False

    # 第三方库降噪：高频请求日志只在 WARNING 以上才入库
    for noisy_name in ("httpx", "httpcore", "urllib3"):
        logging.getLogger(noisy_name).setLevel(logging.WARNING)


def log_service_event(event: str, message: str | None = None, **extra: Any) -> None:
    """
    记录服务生命周期事件（started/stopping/stopped/crashed/reloaded 等）

    场景: daemon 进程启停、异常崩溃、重载配置等关键运维节点
    落地: 走 loguru sink → service_logs 表 + service_events/{service}.log 永久档
    可替换性: 参数无状态，任何进程任何位置都可直接调用
    """
    if not _SERVICE_NAME:
        # 未 setup_logging 时降级为普通 info
        _logger.info(f"service event (pre-setup): {event}")
        return

    payload = {
        "event_type": "service_event",
        "event": event,
        "pid": os.getpid(),
        "hostname": socket.gethostname(),
        **extra,
    }
    _logger.bind(**payload).info(message or f"service event: {event}")


# 对外暴露的 logger 实例，直接 from forge_core.logger import logger 使用
logger = _logger

__all__ = ["setup_logging", "logger", "log_service_event"]
