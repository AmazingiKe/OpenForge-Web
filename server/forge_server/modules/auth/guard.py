# Forge Auth Module - Guarded Router (v4 策略表驱动机制核心)
#
# 职责:
#   - GuardedAPIRouter / guarded_router: 路由文件只声明一次资源名,
#     HTTP method 自动映射动作 (GET→VIEW, POST/PUT/PATCH/DELETE→EDIT)
#   - PERMISSION_REGISTRY: import 期登记全部权限点 (路由声明 = 唯一事实源)
#   - sync_permissions_from_registry: 启动期把 registry upsert 进 permissions 表,
#     registry 之外的系统码软停 (is_active=FALSE, 不删)
#   - warn_unguarded_routes: 漏网检测, 提示未走 guarded_router 的裸路由
# 场景: api/v1 全部业务路由文件; main.py 启动期 sync + 漏网检测
# 可替换性:
#   - 加新资源 = guarded_router("MODULE.RESOURCE", label="...") 一行声明,
#     权限点自动进表、矩阵 UI 自动出现, 零散码零 seed 改动
#   - 单路由覆写: action= / any_of= / auth_only= / public=
#
# 时序约束 (main.py 镜像注释): registry 在 import api.v1 时装满,
# 必须早于 sync_permissions_from_registry (main.py 已核验该顺序)

from dataclasses import dataclass
from typing import Any, Callable, Optional

from fastapi import APIRouter, Depends
from sqlalchemy import text

from forge_core.logger import logger
from forge_server.modules.auth.deps import get_current_user, require_permission

ACTION_VIEW = "VIEW"
ACTION_EDIT = "EDIT"

# HTTP method → 默认动作 (约定优先, 单路由可用 action= 覆写)
_METHOD_DEFAULT_ACTION: dict[str, str] = {
    "GET": ACTION_VIEW,
    "POST": ACTION_EDIT,
    "PUT": ACTION_EDIT,
    "PATCH": ACTION_EDIT,
    "DELETE": ACTION_EDIT,
}

# endpoint 函数上的守卫档位标记, 供启动期漏网检测
GUARD_MARK_ATTR = "__forge_guard__"
GUARD_MARK_GUARDED = "guarded"
GUARD_MARK_AUTH_ONLY = "auth_only"
GUARD_MARK_PUBLIC = "public"


@dataclass(frozen=True)
class PermissionEntry:
    """registry 中的一个权限点 (启动期 upsert 进 permissions 表)"""
    code: str                 # 完整权限码: RESOURCE.ACTION (如 FLOW.PROJECTS.VIEW)
    name: str                 # 中文显示名 (矩阵 UI 行名)
    module: str               # 资源第一段 (FLOW / SETTINGS / ADFLOW / KIDOO)
    action: str               # VIEW / EDIT
    supports_own_scope: bool  # 是否支持 OWN 行级档 (矩阵 UI 渲染三态)


# code → entry; import api.v1 时由 guarded_router 装满
PERMISSION_REGISTRY: dict[str, PermissionEntry] = {}

# 动作 → 显示名前缀 (权限点 name = 前缀 + label)
_ACTION_NAME_PREFIX: dict[str, str] = {
    ACTION_VIEW: "查看",
    ACTION_EDIT: "管理",
}


def _register_resource(
    resource: str,
    label: str,
    own_scope: bool,
    actions: tuple[str, ...] = (ACTION_VIEW, ACTION_EDIT),
) -> None:
    """
    登记资源的权限点 (多文件同资源按 code 去重, 首次登记为准)

    actions 默认 VIEW/EDIT 对; 纯展示页面可只注册 ("VIEW",),
    避免产生无任何功能消费的空 EDIT 码
    """
    module = resource.split(".")[0]
    for action in actions:
        code = f"{resource}.{action}"
        if code in PERMISSION_REGISTRY:
            continue
        PERMISSION_REGISTRY[code] = PermissionEntry(
            code=code,
            name=f"{_ACTION_NAME_PREFIX[action]}{label}",
            module=module,
            action=action,
            # OWN 档只对 EDIT 有意义 (VIEW 无行级语义)
            supports_own_scope=own_scope and action == ACTION_EDIT,
        )


class GuardedAPIRouter(APIRouter):
    """
    资源声明式路由

    职责: 五个 HTTP 动词方法按约定自动挂 require_permission, 并打守卫档位标记
    场景: api/v1 业务路由文件统一替换裸 APIRouter
    可替换性: 覆写参数 (action/any_of/auth_only/public) 让单路由脱离约定,
              约定本身只在 _METHOD_DEFAULT_ACTION 一处定义

    两种模式:
      - 资源模式 (resource 非 None): 声明即登记 VIEW/EDIT 权限点对, 动词按约定挂码
      - 开放模式 (resource=None): 不登记权限点, 动词默认 auth_only
        (个人态/全员基础数据文件用, 防止注册 ACCOUNT.* 之类无意义码)

    注意: 构造时不挂 router 级 get_current_user (否则 public 路由无法豁免);
    guarded 路由的认证由 require_permission 内部 Depends(get_current_user) 完成,
    auth_only 路由单独追加 get_current_user, 行为与旧 router 级依赖等价
    """

    def __init__(
        self,
        resource: Optional[str],
        *,
        label: str = "",
        own_scope: bool = False,
        **kwargs: Any,
    ):
        super().__init__(**kwargs)
        self._resource = resource
        if resource is not None:
            display_label = label
            if not display_label:
                display_label = resource
            _register_resource(resource, display_label, own_scope)

    # ---- 五个动词方法: 统一走 _guarded_verb ----

    def get(self, path: str, **kwargs: Any) -> Callable:  # type: ignore[override]
        return self._guarded_verb("GET", path, kwargs)

    def post(self, path: str, **kwargs: Any) -> Callable:  # type: ignore[override]
        return self._guarded_verb("POST", path, kwargs)

    def put(self, path: str, **kwargs: Any) -> Callable:  # type: ignore[override]
        return self._guarded_verb("PUT", path, kwargs)

    def patch(self, path: str, **kwargs: Any) -> Callable:  # type: ignore[override]
        return self._guarded_verb("PATCH", path, kwargs)

    def delete(self, path: str, **kwargs: Any) -> Callable:  # type: ignore[override]
        return self._guarded_verb("DELETE", path, kwargs)

    def _guarded_verb(self, method: str, path: str, kwargs: dict[str, Any]) -> Callable:
        """计算守卫依赖 + 打标记, 再透传给父类动词方法"""
        action: Optional[str] = kwargs.pop("action", None)
        any_of: Optional[list[str]] = kwargs.pop("any_of", None)
        auth_only: bool = kwargs.pop("auth_only", False)
        public: bool = kwargs.pop("public", False)

        existing = kwargs.pop("dependencies", None)
        if existing is None:
            dependencies = []
        else:
            dependencies = list(existing)

        # 开放模式 (无资源声明) 且未指定 any_of: 动词默认 auth_only
        if self._resource is None and not any_of and not public:
            if action is not None:
                # 快速失败: 没有资源就推不出权限码
                raise ValueError("开放模式路由不支持 action 覆写, 请改用 any_of 指定完整权限码")
            auth_only = True

        if public:
            mark = GUARD_MARK_PUBLIC
        elif auth_only:
            mark = GUARD_MARK_AUTH_ONLY
            dependencies.append(Depends(get_current_user))
        else:
            mark = GUARD_MARK_GUARDED
            if any_of:
                codes = list(any_of)
            else:
                if action is None:
                    final_action = _METHOD_DEFAULT_ACTION[method]
                else:
                    final_action = action
                codes = [f"{self._resource}.{final_action}"]
            dependencies.append(Depends(require_permission(*codes)))

        kwargs["dependencies"] = dependencies
        parent_decorator = getattr(super(), method.lower())(path, **kwargs)

        def decorator(func: Callable) -> Callable:
            # 标记打在原函数上, 漏网检测经 route.endpoint 读取
            setattr(func, GUARD_MARK_ATTR, mark)
            return parent_decorator(func)

        return decorator


def guarded_router(
    resource: Optional[str] = None,
    *,
    label: str = "",
    own_scope: bool = False,
    **router_kwargs: Any,
) -> GuardedAPIRouter:
    """
    创建资源声明式路由

    resource:  权限码前缀 (如 "FLOW.PROJECTS"), module = 第一段;
               None = 开放模式 (动词默认 auth_only, 不登记权限点)
    label:     中文名, 生成权限点显示名 "查看{label}" / "管理{label}"
    own_scope: 该资源 EDIT 是否支持 OWN 行级档 (本期仅 ADFLOW)
    """
    return GuardedAPIRouter(resource, label=label, own_scope=own_scope, **router_kwargs)


def register_page_resource(
    resource: str,
    *,
    label: str,
    own_scope: bool = False,
    actions: tuple[str, ...] = (ACTION_VIEW, ACTION_EDIT),
) -> None:
    """
    登记"纯前端页面级"权限点 (无后端专属路由的页面, 如 FLOW.STATUS / FLOW.TEAM:
    页面数据走 work_units / users 等共享接口, 权限码仅用于前端 nav/页面门控)

    actions=("VIEW",) 用于纯展示页 (无编辑功能, 不注册空 EDIT 码)
    调用处: api/v1/router.py 路由挂载旁, 与 include_router 同级可见
    """
    _register_resource(resource, label, own_scope, actions)


# ============================================================
# 启动期: registry → permissions 表 同步
# ============================================================


def sync_permissions_from_registry() -> None:
    """
    把 PERMISSION_REGISTRY upsert 进 permissions 表 (幂等)

    - 新码 INSERT; 已有码 UPDATE module/action/supports_own_scope 并复活 is_active
      (不覆盖 name, 保留管理员后台改过的显示名)
    - is_system=TRUE 且不在 registry 的码 → is_active=FALSE 软停
      (只加不删铁律; role_permissions 关联保留, 码恢复声明后授权自动回来)
    - 管理员手建的 is_system=FALSE 权限点永不动
    - registry 为空 = 路由尚未迁移, 直接跳过 (防误停全部系统码)
    """
    # 延迟 import: 避免 guard 在 main.py 顶部被间接 import 时过早建立 DB 依赖
    from forge_server.core.database import engine

    if not PERMISSION_REGISTRY:
        logger.info("权限 registry 为空, 跳过 sync (路由尚未迁移到 guarded_router)")
        return

    import uuid

    registry_codes = list(PERMISSION_REGISTRY.keys())
    with engine.begin() as conn:
        for entry in PERMISSION_REGISTRY.values():
            conn.execute(
                text(
                    "INSERT INTO permissions "
                    "(id, code, name, module, action, note, is_system, is_active, supports_own_scope) "
                    "VALUES (:id, :code, :name, :module, :action, '', TRUE, TRUE, :sos) "
                    "ON CONFLICT (code) DO UPDATE SET "
                    "module = EXCLUDED.module, action = EXCLUDED.action, "
                    "supports_own_scope = EXCLUDED.supports_own_scope, is_active = TRUE"
                ),
                {
                    "id": str(uuid.uuid4()),
                    "code": entry.code,
                    "name": entry.name,
                    "module": entry.module,
                    "action": entry.action,
                    "sos": entry.supports_own_scope,
                },
            )

        deactivated = conn.execute(
            text(
                "UPDATE permissions SET is_active = FALSE "
                "WHERE is_system = TRUE AND is_active = TRUE AND NOT (code = ANY(:codes))"
            ),
            {"codes": registry_codes},
        ).rowcount or 0

    logger.info(f"权限点 sync 完成: registry={len(registry_codes)} 个码, 软停废码={deactivated} 个")


# ============================================================
# 启动期: 漏网检测 (只警不断)
# ============================================================


def warn_unguarded_routes(
    app: Any,
    prefix: str = "/api/v1",
    exempt_prefixes: tuple[str, ...] = ("/api/v1/auth", "/api/v1/health"),
) -> None:
    """
    遍历 app.routes, 对 prefix 下未走 guarded_router 的裸路由打 warning

    exempt_prefixes: 明示豁免 (如 /auth/* 登录注册链路保持手工管理, /health 监控探活必须公开)
    """
    from fastapi.routing import APIRoute

    unguarded = 0
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        if not route.path.startswith(prefix):
            continue
        exempted = False
        for exempt in exempt_prefixes:
            if route.path.startswith(exempt):
                exempted = True
                break
        if exempted:
            continue
        if hasattr(route.endpoint, GUARD_MARK_ATTR):
            continue
        unguarded += 1
        methods = "/".join(sorted(route.methods or []))
        logger.warning(f"未走 guarded_router 的裸路由: {methods} {route.path}")
    if unguarded == 0:
        logger.info(f"漏网检测通过: {prefix} 下全部路由已声明守卫档位")
