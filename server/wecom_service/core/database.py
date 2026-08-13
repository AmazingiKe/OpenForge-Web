import os

from sqlmodel import create_engine, Session
from .config import settings

if not settings.DATABASE_URL:
    raise ValueError("错误: .env 文件中未配置 DATABASE_URL")

# 连接池健康参数：避免定时任务空闲后连接被 PG / 中间件断开导致复用即炸
# pool_pre_ping：复用前探活，死连接立即丢弃并重建
# pool_recycle：主动回收时间（秒），需短于中间件空闲断链阈值
_POOL_PRE_PING = True
_POOL_RECYCLE_SEC = int(os.getenv("DB_POOL_RECYCLE_SEC", "1800"))
_POOL_SIZE = int(os.getenv("DB_POOL_SIZE", "5"))
_POOL_MAX_OVERFLOW = int(os.getenv("DB_POOL_MAX_OVERFLOW", "10"))

engine = create_engine(
    settings.DATABASE_URL,
    echo=False,
    pool_pre_ping=_POOL_PRE_PING,
    pool_recycle=_POOL_RECYCLE_SEC,
    pool_size=_POOL_SIZE,
    max_overflow=_POOL_MAX_OVERFLOW,
)

def get_session():
    """
    [职责] 数据库会话生成器
    [场景] FastAPI 依赖注入，用于每个请求的独立事务
    """
    with Session(engine) as session:
        yield session
