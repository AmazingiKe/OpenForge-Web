# 权限守卫断言脚本 (v4 安全回归)
#
# 职责: 内省 FastAPI 真实依赖解析树 (route.dependant), 证明 guarded_router 的
#   约定自动挂码确实生效 —— 不是看装饰器写了什么, 而是看 FastAPI 启动后会解析什么
# 场景: 权限相关改动后跑一次; 任何断言失败 exit 1
# 可替换性: 规则全部在本文件常量区, 路由档位变化只改白名单
#
# 断言规则:
#   R1 覆盖完整性: /api/v1 下每条路由 (豁免前缀除外) 都必须有 __forge_guard__ 档位标记
#   R2 守卫真实性: 标记为 guarded 的路由, dependant 树里必须真实挂着 require_permission
#      依赖 (凭 __forge_required_codes__ 识别), 缺失 = 标记与实际脱节, 立即失败
#   R3 写路由强度: POST/PUT/PATCH/DELETE 的 guarded 路由, 要求的权限码必须含 .EDIT,
#      除非在 WRITE_VIEW_ALLOWLIST 显式白名单 (POST 形态的批量只读查询)
#   R4 认证兜底: 标记为 auth_only 的路由, dependant 树里必须真实挂着 get_current_user
#   R5 公开路由清点: public 路由全量打印, 人工核对清单是否符合预期
#
# 运行: cd server && python -X utf8 ../scripts/server/forge_server/auth/verify_route_guards.py

import sys

from fastapi.routing import APIRoute

from forge_server.main import app
from forge_server.modules.auth.deps import get_current_user
from forge_server.modules.auth.guard import (
    GUARD_MARK_ATTR,
    GUARD_MARK_AUTH_ONLY,
    GUARD_MARK_GUARDED,
    GUARD_MARK_PUBLIC,
)

API_PREFIX = "/api/v1"

# 豁免前缀 (与 main.py warn_unguarded_routes 保持一致)
EXEMPT_PREFIXES = (
    "/api/v1/auth",      # 登录注册链路手工管理
    "/api/v1/health",    # 监控探活必须公开
    "/api/v1/kidoo",     # C4D 直连约束, 待 FORGE_API_KEYS 收口
)

# R3 白名单: POST 形态的批量只读查询, 允许写方法只要求 VIEW
WRITE_VIEW_ALLOWLIST = {
    ("POST", "/api/v1/flow/time-spans/batch-by-work-units"),
    ("POST", "/api/v1/flow/time-spans/batch-by-work-units-in-range"),
    ("POST", "/api/v1/flow/time-spans/detect-overlaps"),
}

WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def _collect_required_codes(route: APIRoute) -> list[tuple[str, ...]]:
    """从 dependant 树提取该路由真实挂载的 require_permission 权限码组"""
    found = []
    for dep in route.dependant.dependencies:
        codes = getattr(dep.call, "__forge_required_codes__", None)
        if codes:
            found.append(tuple(codes))
    return found


def _has_auth_dep(route: APIRoute) -> bool:
    """dependant 树里是否真实挂着 get_current_user (auth_only 的认证兜底)"""
    for dep in route.dependant.dependencies:
        if dep.call is get_current_user:
            return True
    return False


def main() -> int:
    violations: list[str] = []
    public_routes: list[str] = []
    guarded_count = 0
    auth_only_count = 0

    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        if not route.path.startswith(API_PREFIX):
            continue
        exempted = False
        for prefix in EXEMPT_PREFIXES:
            if route.path.startswith(prefix):
                exempted = True
                break
        if exempted:
            continue

        methods = sorted(route.methods or [])
        label = f"{'/'.join(methods)} {route.path}"
        mark = getattr(route.endpoint, GUARD_MARK_ATTR, None)

        # R1: 覆盖完整性
        if mark is None:
            violations.append(f"[R1 无档位标记] {label}")
            continue

        if mark == GUARD_MARK_PUBLIC:
            public_routes.append(label)
            continue

        if mark == GUARD_MARK_AUTH_ONLY:
            auth_only_count += 1
            # R4: 认证兜底
            if not _has_auth_dep(route):
                violations.append(f"[R4 auth_only 但未挂 get_current_user] {label}")
            continue

        if mark == GUARD_MARK_GUARDED:
            guarded_count += 1
            code_groups = _collect_required_codes(route)
            # R2: 守卫真实性
            if not code_groups:
                violations.append(f"[R2 guarded 但 dependant 树无权限依赖] {label}")
                continue
            # R3: 写路由强度
            for method in methods:
                if method not in WRITE_METHODS:
                    continue
                if (method, route.path) in WRITE_VIEW_ALLOWLIST:
                    continue
                for codes in code_groups:
                    has_edit = False
                    for code in codes:
                        if code.endswith(".EDIT"):
                            has_edit = True
                    if not has_edit:
                        violations.append(
                            f"[R3 写路由未要求 EDIT] {label} 实际要求: {codes}"
                        )
            continue

        violations.append(f"[未知档位 {mark}] {label}")

    print(f"守卫路由: {guarded_count} 条 / auth_only: {auth_only_count} 条")
    print(f"public 路由 ({len(public_routes)} 条, 人工核对):")
    for line in sorted(public_routes):
        print(f"  {line}")

    if violations:
        print(f"\n断言失败 {len(violations)} 条:")
        for v in violations:
            print(f"  {v}")
        return 1

    print("\n全部守卫断言通过 (R1 覆盖 / R2 真实挂载 / R3 写路由 EDIT / R4 认证兜底)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
