from fastapi import APIRouter

from forge_server.modules.auth.guard import register_page_resource

from forge_server.api.v1 import auth, kidoo, wechat
from forge_server.api.v1.account import (
    avatar as account_avatar,
    info as account_info,
    preferences as account_preferences,
    sessions as account_sessions,
)
from forge_server.api.v1.adflow import (
    markers as adflow_markers,
    projects as adflow_projects,
    tags as adflow_tags,
    tasks as adflow_tasks,
)
from forge_server.api.v1.ai import analysis
from forge_server.api.v1.ai import conversations as ai_conversations
from forge_server.api.v1.asset import (
    generate as asset_generate,
    library as asset_library,
    scan as asset_scan,
    tags as asset_tags,
)
from forge_server.api.v1.calendar import holidays as calendar_holidays
from forge_server.api.v1.flow import (
    pipeline_steps,
    pipeline_templates,
    project_type_categories,
    projects,
    time_spans,
    timeline_layout_prefs,
    work_kinds,
    work_units,
)
from forge_server.api.v1.organization import (
    outsource_categories,
    user_rates,
    users,
    vendors,
)
from forge_server.api.v1.search import search
from forge_server.api.v1.system import (
    career_levels,
    categories,
    departments,
    permissions as system_permissions,
    preferences as system_preferences,
    roles,
    version as system_version,
)

router = APIRouter()

# 纯前端页面级权限点 (无后端专属路由): 状态面板/团队页的数据走 work_units / users 共享接口,
# 权限码仅用于前端 nav/页面门控; 在此显式登记保持矩阵完整 (registry = 权限点唯一事实源)
# STATUS 个人/团队是同路由折叠的两个窗口, 各自单 VIEW 码把门 (页面纯展示, 不注册空 EDIT 码);
# 历史空码 STATUS.EDIT 因不再声明由 sync 自动软停
register_page_resource("FLOW.STATUS", label="状态面板", actions=("VIEW",))
register_page_resource("FLOW.STATUS_TEAM", label="状态面板·团队视图", actions=("VIEW",))
register_page_resource("FLOW.TEAM", label="团队成员页")

router.include_router(auth.router, prefix="/auth", tags=["auth"])

# 当前用户视角 (/account/*): 信息 / 头像 / 偏好等 (从 auth 拆出读路径, /auth 留动作)
router.include_router(account_info.router, prefix="/account", tags=["account-info"])
router.include_router(account_avatar.router, prefix="/account", tags=["account-avatar"])
router.include_router(account_preferences.router, prefix="/account", tags=["account-preferences"])
router.include_router(account_sessions.router, prefix="/account", tags=["account-sessions"])

router.include_router(categories.router, prefix="/system/categories", tags=["system-categories"])
router.include_router(roles.router, prefix="/system/roles", tags=["system-roles"])
router.include_router(
    system_permissions.router,
    prefix="/system/permissions",
    tags=["system-permissions"],
)
router.include_router(departments.router, prefix="/system/departments", tags=["system-departments"])
router.include_router(career_levels.router, prefix="/system/career-levels", tags=["system-career-levels"])
# 系统级公用偏好 (全局 key-value, 与个人偏好对仗)
router.include_router(system_preferences.router, prefix="/system", tags=["system-preferences"])
# 节假日日历 (休/班日唯一事实源: 时间线裁剪节假日 / 阶段二成本计算复用)
router.include_router(calendar_holidays.router, prefix="/calendar/holidays", tags=["calendar-holidays"])
# 版本/构建指纹查询 (前端轮询热更新提示, 无需鉴权)
router.include_router(system_version.router, prefix="/system", tags=["system-version"])

router.include_router(users.router, prefix="/organization/users", tags=["organization-users"])
router.include_router(user_rates.router, prefix="/organization/user-rates", tags=["organization-user-rates"])
router.include_router(vendors.router, prefix="/organization/vendors", tags=["organization-vendors"])
router.include_router(
    outsource_categories.router,
    prefix="/organization/outsource-categories",
    tags=["organization-outsource-categories"],
)

router.include_router(projects.router, prefix="/flow/projects", tags=["flow-projects"])
router.include_router(
    project_type_categories.router,
    prefix="/flow/project-type-categories",
    tags=["flow-project-type-categories"],
)
router.include_router(work_kinds.router, prefix="/flow/work-kinds", tags=["flow-work-kinds"])
router.include_router(
    pipeline_steps.router,
    prefix="/flow/pipeline-steps",
    tags=["flow-pipeline-steps"],
)
router.include_router(
    pipeline_templates.router,
    prefix="/flow/pipeline-templates",
    tags=["flow-pipeline-templates"],
)
router.include_router(work_units.router, prefix="/flow/work-units", tags=["flow-work-units"])
router.include_router(time_spans.router, prefix="/flow/time-spans", tags=["flow-time-spans"])
router.include_router(
    timeline_layout_prefs.router,
    prefix="/flow/timeline-layout-prefs",
    tags=["flow-timeline-layout-prefs"],
)

router.include_router(analysis.router, prefix="/ai", tags=["ai-analysis"])
router.include_router(ai_conversations.router, prefix="/ai", tags=["ai-conversations"])
router.include_router(asset_generate.router, prefix="/asset", tags=["asset-demo"])
# ForgeAsset 资产库（旧项目扫描入库 + 标签 + 浏览读端）
router.include_router(asset_library.router, prefix="/asset/library", tags=["asset-library"])
router.include_router(asset_tags.router, prefix="/asset/tags", tags=["asset-tags"])
router.include_router(asset_scan.router, prefix="/asset", tags=["asset-scan"])
router.include_router(search.router, prefix="", tags=["search"])
router.include_router(wechat.router, prefix="/wechat", tags=["wechat"])
router.include_router(kidoo.router, prefix="/kidoo", tags=["kidoo"])

# AdFlow 老板广告排期工具（独立 5 表，预埋 forge 主表迁移钩子）
router.include_router(adflow_tags.router, prefix="/adflow/tags", tags=["adflow-tags"])
router.include_router(adflow_projects.router, prefix="/adflow/projects", tags=["adflow-projects"])
router.include_router(adflow_tasks.router, prefix="/adflow", tags=["adflow-tasks"])
router.include_router(adflow_markers.router, prefix="/adflow", tags=["adflow-markers"])
