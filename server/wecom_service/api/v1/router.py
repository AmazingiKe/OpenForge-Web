"""
[职责] WeComService v1 API 路由聚合器
[场景] 统一注册所有 /api/v1/wecom/* 路由，与 Forge API 风格对齐
[说明] main.py 仅需一行 include_router(router, prefix="/api/v1")
"""

import sys
from pathlib import Path
from fastapi import APIRouter, Depends

from wecom_service.api.deps import get_api_key

# 设置 sys.path，使子路由模块可以导入 core 等
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from . import health, token, departments, approvals, sync, link, vacation

# 聚合器：所有企业微信数据与控制接口仅允许服务间调用。
# 如需公开存活探针，应在独立的最小化路由中实现，不能复用本路由树。
router = APIRouter(dependencies=[Depends(get_api_key)])

router.include_router(health.router, prefix="/wecom/health", tags=["系统"])
router.include_router(token.router, prefix="/wecom/token", tags=["系统"])
router.include_router(
    departments.router, prefix="/wecom/departments", tags=["微信企业号 / 组织架构"]
)
router.include_router(
    approvals.router, prefix="/wecom/approvals", tags=["审批", "假期"]
)
router.include_router(sync.router, prefix="/wecom/sync", tags=["数据同步"])
router.include_router(link.router, prefix="/wecom/link", tags=["用户关联"])
router.include_router(vacation.router, prefix="/wecom/vacation", tags=["假期"])
