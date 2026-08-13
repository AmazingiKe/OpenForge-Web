"""
职责: 提供日志数据库的 SQLAlchemy engine 与独立 metadata 基类
场景: 任务运行日志（如 WeComSyncTaskLog）写入 forge_pipeline_log 库
可替换性: 所有继承 LogDBModel 的表由 init_log_tables 自动建到日志库
"""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import MetaData, text
from sqlmodel import SQLModel, create_engine

# server/.env 路径：从 server/forge_core/log_db.py 上溯两层
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

_LOG_DB_URL = os.getenv("PIPELINE_LOG_DB_URL", "")
if not _LOG_DB_URL:
    raise RuntimeError("PIPELINE_LOG_DB_URL 未配置")

# 连接池健康参数：日志库同样被定时任务长期空闲复用，必须开 pre_ping 防死连接
_POOL_PRE_PING = True
_POOL_RECYCLE_SEC = int(os.getenv("DB_POOL_RECYCLE_SEC", "1800"))
_POOL_SIZE = int(os.getenv("LOG_DB_POOL_SIZE", "3"))
_POOL_MAX_OVERFLOW = int(os.getenv("LOG_DB_POOL_MAX_OVERFLOW", "5"))

log_engine = create_engine(
    _LOG_DB_URL,
    echo=False,
    pool_pre_ping=_POOL_PRE_PING,
    pool_recycle=_POOL_RECYCLE_SEC,
    pool_size=_POOL_SIZE,
    max_overflow=_POOL_MAX_OVERFLOW,
)


class LogDBModel(SQLModel):
    """
    职责: 日志库表的独立 metadata 基类
    场景: 任务运行类持久化数据继承此类，避免污染业务库 metadata
    可替换性: 切换日志库只需修改 PIPELINE_LOG_DB_URL
    """

    metadata = MetaData()


def init_log_tables() -> None:
    """启动时建表（幂等），仅建 LogDBModel 子类对应的表"""
    LogDBModel.metadata.create_all(log_engine)


def run_log_db_migrations() -> None:
    """日志库轻量迁移：维护已有表的字段增量（幂等）

    变更记录：
    - details JSONB 字段已被拆分至独立表 wecom_sync_task_item，
      此处 DROP 以彻底切换；新表由 init_log_tables 自动建立。
    """
    with log_engine.connect() as conn:
        conn.execute(
            text(
                """
                ALTER TABLE wecom_sync_task_log
                  DROP COLUMN IF EXISTS details
                """
            )
        )
        conn.commit()
