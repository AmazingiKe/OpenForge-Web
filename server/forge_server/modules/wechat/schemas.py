# 企业微信模块 - Pydantic Schemas

from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, List
from forge_server.modules.wechat.models import TokenStatus


# ============================================================================
# Token Schemas
# ============================================================================

class WeComTokenBase(BaseModel):
    """Token基础Schema"""
    access_token: str
    status: TokenStatus
    expires_at: datetime
    corp_id: str


class WeComTokenResponse(WeComTokenBase):
    """Token响应Schema"""
    id: str
    refresh_count: int
    error_count: int
    last_error: Optional[str] = None
    refreshed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


