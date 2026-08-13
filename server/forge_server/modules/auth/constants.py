# Forge Auth Module - Constants
#
# 职责: 所有内置角色 code / 权限点 code / scope 档位字符串只此一份
# 场景: seed / service / router / 跨模块业务校验 一律 import 这里
# 可替换性 (v4 策略表驱动):
#   - 权限点唯一事实源 = 路由 guarded_router 声明 (启动期自动注册进 permissions 表),
#     本文件的 PERM_* 与前端 shared/constants/permissions.ts 是事实源的镜像
#   - 新增资源 → 路由 guarded_router 一行声明 + 本文件加 PERM_* + 前端 PERMISSIONS dict
#   - 其它地方禁止再出现 "SUPER_ADMIN" 等裸字符串

# ============================================================
# 角色 code (与 seed._ROLES 一一对应)
# ============================================================

ROLE_SUPER_ADMIN = "SUPER_ADMIN"
ROLE_PROJECT_MANAGER = "PROJECT_MANAGER"
ROLE_PRODUCER = "PRODUCER"
ROLE_ARTIST = "ARTIST"
ROLE_VIEWER = "VIEWER"


# ============================================================
# 权限点 code (与 seed._PERMISSIONS 一一对应)
# ============================================================

# Flow 模块
PERM_FLOW_PROJECTS_VIEW = "FLOW.PROJECTS.VIEW"
PERM_FLOW_PROJECTS_EDIT = "FLOW.PROJECTS.EDIT"
PERM_FLOW_WORK_UNITS_VIEW = "FLOW.WORK_UNITS.VIEW"
PERM_FLOW_WORK_UNITS_EDIT = "FLOW.WORK_UNITS.EDIT"
PERM_FLOW_TIMELINE_VIEW = "FLOW.TIMELINE.VIEW"
PERM_FLOW_TIMELINE_EDIT = "FLOW.TIMELINE.EDIT"
PERM_FLOW_VENDORS_VIEW = "FLOW.VENDORS.VIEW"
PERM_FLOW_VENDORS_EDIT = "FLOW.VENDORS.EDIT"
PERM_FLOW_FINANCIAL_VIEW = "FLOW.FINANCIAL.VIEW"
PERM_FLOW_FINANCIAL_EDIT = "FLOW.FINANCIAL.EDIT"
PERM_FLOW_TEAM_VIEW = "FLOW.TEAM.VIEW"
PERM_FLOW_TEAM_EDIT = "FLOW.TEAM.EDIT"
# 状态面板: 个人/团队是同路由折叠的两个窗口, 各自单 VIEW 码把门;
# STATUS.EDIT 历史空码已软停 (无任何功能消费)
PERM_FLOW_STATUS_VIEW = "FLOW.STATUS.VIEW"
PERM_FLOW_STATUS_TEAM_VIEW = "FLOW.STATUS_TEAM.VIEW"

# Settings 模块
PERM_SETTINGS_VIEW = "SETTINGS.VIEW"
PERM_SETTINGS_EDIT = "SETTINGS.EDIT"

# AdFlow 模块
PERM_ADFLOW_VIEW = "ADFLOW.VIEW"
PERM_ADFLOW_EDIT = "ADFLOW.EDIT"

# 注: Kidoo 读端与 pipeline_steps GET 同约束 (C4D / 浏览器直连无 session),
# 在 FORGE_API_KEYS 服务级鉴权落地前保持 public, 不设权限码 (设了也守不住, 反成安全错觉)


# ============================================================
# 权限 scope 档位 (role_permissions.scope)
# ============================================================

# 全量: 可操作任何人的数据
SCOPE_ALL = "ALL"
# 行级: 仅可操作 owner 是自己的数据 (judgement 走 authz.can, 业务禁止自行比对 owner)
SCOPE_OWN = "OWN"
