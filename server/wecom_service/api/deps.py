import secrets

from fastapi import Security, HTTPException, status
from fastapi.security import APIKeyHeader
from ..core.config import settings

# 定义 Header 名称
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)

async def get_api_key(api_key: str = Security(api_key_header)):
    """
    [职责] API-Key 强校验依赖项
    [场景] 用于保护私密接口 (Port 21868)
    [策略] 隐身模式：Key 不匹配直接报 404，不暴露接口存在
    """
    expected_api_key = settings.WECHAT_SERVER_API_KEY
    if expected_api_key and api_key and secrets.compare_digest(api_key, expected_api_key):
        return api_key
    
    # 隐身逻辑：验证失败直接 404
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Not Found"
    )
