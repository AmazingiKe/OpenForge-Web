
import os

from sqlmodel import create_engine, Session
from .config import config

# 获取数据库连接 URL
DATABASE_URL = config.DATABASE_URL

# 连接池健康参数：统一策略，防止空闲连接被中间件断开后复用即报 OperationalError
_POOL_PRE_PING = True
_POOL_RECYCLE_SEC = int(os.getenv("DB_POOL_RECYCLE_SEC", "1800"))
_POOL_SIZE = int(os.getenv("DB_POOL_SIZE", "5"))
_POOL_MAX_OVERFLOW = int(os.getenv("DB_POOL_MAX_OVERFLOW", "10"))

if DATABASE_URL:
    # 兼容性处理：如果是异步连接字符串，在同步模式下替换为 psycopg2
    if "postgresql+asyncpg" in DATABASE_URL:
        DATABASE_URL = DATABASE_URL.replace("postgresql+asyncpg", "postgresql+psycopg2")

    engine = create_engine(
        DATABASE_URL,
        echo=False,
        pool_pre_ping=_POOL_PRE_PING,
        pool_recycle=_POOL_RECYCLE_SEC,
        pool_size=_POOL_SIZE,
        max_overflow=_POOL_MAX_OVERFLOW,
    )
else:
    raise ValueError("❌ 环境变量 DATABASE_URL 未设置")

def get_session():
    """
    依赖注入函数：获取数据库会话。
    使用 yield 确保请求结束后会自动关闭会话。
    """
    with Session(engine) as session:
        yield session
