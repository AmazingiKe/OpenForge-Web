"""
[职责] Token 管理端点
[场景] 本地 Token 状态查询与管理
[可替换性] 可替换为更完善的 Token 管理方案
"""

from fastapi import APIRouter

# 路由创建
router = APIRouter()

@router.get("/")
async def get_wecom_token_status():
    """
    Token 由服务端直接用于调用企业微信 API，不通过 HTTP 下发。
    本端点只用于确认私有路由鉴权链路可用。
    """
    return {"ok": True, "message": "Token is managed server-side."}
