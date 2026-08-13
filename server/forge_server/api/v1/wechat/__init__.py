# 企业微信 API 路由
# 注：同步功能已迁移到 WeComService，此模块仅保留审批时间线接口

from fastapi import APIRouter, Depends
from . import approvals
from forge_server.modules.auth.deps import get_current_user

router = APIRouter(dependencies=[Depends(get_current_user)])

# 注册子路由
router.include_router(approvals.router, tags=["企业微信-审批时间线"])
