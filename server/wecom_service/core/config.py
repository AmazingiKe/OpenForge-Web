"""
config.py

加载wecom_service的全局配置


"""
import os
from pathlib import Path
from dotenv import load_dotenv

class Settings:
    """
    [职责] 全局配置管理
    [场景] 加载环境变量并提供类型安全的配置访问
    """
    def __init__(self):
        self._load_env()

    def _load_env(self):
        """
        [职责] 递归加载 .env 文件
        [策略] 优先当前目录 -> server 目录 -> 项目根目录
        """
        _load_dirs = [
            Path(__file__).resolve().parents[1],  # wecom_service/core/.. -> wecom_service
            Path(__file__).resolve().parents[2],  # server
            Path(__file__).resolve().parents[3],  # project root
        ]
        for _d in _load_dirs:
            _env = _d / ".env"
            if _env.exists():
                load_dotenv(_env)
                break
        else:
            load_dotenv()

    @property
    def DATABASE_URL(self) -> str:
        url = os.getenv("DATABASE_URL", "")
        if "postgresql+asyncpg://" in url:
            url = url.replace("postgresql+asyncpg://", "postgresql+psycopg2://")
        return url

    @property
    def WECOM_CORP_ID(self) -> str:
        return os.getenv("WECHAT_CORP_ID", "")

    @property
    def WECOM_CORP_SECRET(self) -> str:
        return os.getenv("WECHAT_AGENT_SECRET", "")

    @property
    def WECOM_ADDRESS_BOOK_SECRET(self) -> str:
        return os.getenv("WECHAT_ADDRESS_BOOK_SECRET", "")
    
    @property
    def WECOM_PORT(self) -> int:
        return int(os.getenv("WECOM_PORT", "8001"))
    
    @property
    def WECHAT_SERVER_API_KEY(self) -> str:
        return os.getenv("WECHAT_SERVER_API_KEY", "")

    @property
    def WECHAT_SERVER_API_URL(self) -> str:
        """
        [职责] 阿里云代理服务器地址
        """
        return os.getenv("WECHAT_SERVER_API_URL", "https://qyapi.weixin.qq.com")

    @property
    def CORS_ORIGINS(self) -> list[str]:
        raw_value = os.getenv("CORS_ORIGINS", "http://localhost:5173")
        origins: list[str] = []
        for item in raw_value.split(","):
            origin = item.strip()
            if origin:
                origins.append(origin)
        return origins

settings = Settings()
