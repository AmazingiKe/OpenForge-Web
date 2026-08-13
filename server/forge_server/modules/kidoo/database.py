# Kidoo 模块 - 只读数据库连接
# 连接 ktrk_kidoo，禁止写操作

from sqlmodel import create_engine, Session
from forge_server.core.config import config


def _get_engine():
    """获取 kidoo 引擎，未配置时返回 None"""
    url = config.KIDOO_DATABASE_URL
    if not url:
        return None
    if "postgresql+asyncpg" in url:
        url = url.replace("postgresql+asyncpg", "postgresql+psycopg2")
    if "postgresql+psycopg2" not in url and url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return create_engine(url, echo=False)


_engine = _get_engine()


def is_configured() -> bool:
    """Kidoo 是否已配置"""
    return _engine is not None


def get_kidoo_session():
    """
    依赖注入：获取 kidoo 只读会话。
    未配置时 yield None，由调用方处理 503。
    """
    if _engine is None:
        yield None
        return
    with Session(_engine) as session:
        yield session
