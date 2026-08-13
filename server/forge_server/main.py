import os
import sys
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect, text
from sqlmodel import SQLModel

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from forge_server.api import v1
from forge_server.core.config import config
from forge_server.core.database import engine
from forge_core.logger import logger, setup_logging
from forge_server.core.middleware import LoggingMiddleware
from forge_server.modules.adflow.models import (
    AdFlowProject,
    AdFlowTag,
    AdFlowTask,
    AdFlowUserLink,
)
from forge_server.modules.adflow.migrate import ensure_adflow_columns
from forge_server.modules.flow.migrate import (
    ensure_flow_schema,
    ensure_time_span_grid_check,
    ensure_work_unit_code_index,
)
from forge_server.modules.adflow.seed import init_system_tags
from forge_server.modules.asset.models import (
    AssetItem,
    AssetProject,
    AssetScanRoot,
    AssetTag,
    AssetTagLink,
)
from forge_server.modules.asset.seed import init_asset_tag_groups
from forge_server.modules.calendar.models import HolidayDay
from forge_server.modules.calendar.seed import init_cn_holidays
from forge_server.modules.ai.models import (
    AIProviderConfig,
    AISystemConfig,
    FlowAnalysisResult,
    StatusAdviceResult,
)
from forge_server.modules.flow.models import (
    ExtraDetail,
    InternalDetail,
    OutsourceDetail,
    PipelineStep,
    ProductionDetail,
    Project,
    ProjectTypeCategory,
    TimeSpan,
    TimelineLayoutPref,
    WorkKindCategory,
    WorkTimeLink,
    WorkUnit,
)
from forge_server.modules.organization.models import OutsourceCategory, User, UserRate, Vendor
from forge_server.modules.system.models import (
    AppVersion,
    BasicCategory,
    CareerLevelCategory,
    DepartmentCategory,
    Permission,
    RoleAuthority,
    RolePermission,
    SystemPreference,
    UserRoleAssignment,
)
from forge_server.core.build_info import BUILD_INFO
from forge_server.modules.auth.models import (
    AuthFailedAttempt,
    PasswordSetupToken,
    UserCredential,
    UserDevice,
    UserSession,
)
from forge_server.modules.auth.guard import sync_permissions_from_registry, warn_unguarded_routes
from forge_server.modules.auth.migrate import ensure_auth_schema
from forge_server.modules.auth.migrate_v3_perms import migrate_v2_to_v3_permissions
from forge_server.modules.auth.migrate_v4_scope import migrate_v4_scope
from forge_server.modules.auth.seed import seed_auth_data
from forge_server.modules.wechat.models import (
    ExternalIdentityLink,
    WeComDepartment,
    WeComToken,
    WeComUser,
)
from forge_server.tasks.scheduler import shutdown_scheduler, start_scheduler

API_ROOT = "/api"
API_VERSION = "/v1"
API_V1_PREFIX = API_ROOT + API_VERSION


def run_lightweight_migrations() -> None:
    inspector = inspect(engine)
    table_names = set(inspector.get_table_names())

    if "ai_provider_config" in table_names:
        column_defs = {col["name"]: col for col in inspector.get_columns("ai_provider_config")}
        columns = set(column_defs.keys())
        if "display_name" in columns and "note" not in columns:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE ai_provider_config RENAME COLUMN display_name TO note"))
            logger.info("数据库迁移：ai_provider_config.display_name → note")

        if "tag" in columns:
            tag_type_name = str(column_defs["tag"].get("type", "")).upper()
            if "ARRAY" not in tag_type_name and "[]" not in tag_type_name:
                with engine.begin() as conn:
                    conn.execute(
                        text(
                            "ALTER TABLE ai_provider_config "
                            "ALTER COLUMN tag TYPE text[] "
                            "USING CASE "
                            "WHEN tag IS NULL OR btrim(tag) = '' THEN NULL "
                            "ELSE string_to_array(replace(tag, ' ', ''), ',') "
                            "END"
                        )
                    )
                logger.info("数据库迁移：ai_provider_config.tag → text[]")

    if "work_time_links" in table_names:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS idx_work_time_links_work_unit_active "
                    "ON work_time_links (work_unit_id, is_active)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS idx_work_time_links_time_span_active "
                    "ON work_time_links (time_span_id, is_active)"
                )
            )

    if "time_spans" in table_names:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS idx_time_spans_start_active "
                    "ON time_spans (start_at, is_active)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS idx_time_spans_end_active "
                    "ON time_spans (end_at, is_active)"
                )
            )

    if "projects" in table_names:
        project_columns = {col["name"] for col in inspector.get_columns("projects")}
        if "project_type_id" not in project_columns:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE projects ADD COLUMN project_type_id VARCHAR NULL"))
            logger.info("数据库迁移：projects.project_type_id 列已添加")

    # AdFlow 模块自治迁移：项目类型 + 色板 + 标签归属字段补齐
    if "adflow_projects" in table_names or "adflow_tags" in table_names:
        ensure_adflow_columns()

    # Flow 模块自治迁移（ADR-0009）：work_time_links 追加 UI 布局列 + 回填旧 timeline_layout_prefs
    if "work_time_links" in table_names:
        ensure_flow_schema()

    # Flow 读端优化：work_units 补 (project_id, code) 复合索引，支撑项目维度 code list
    if "work_units" in table_names:
        ensure_work_unit_code_index()

    # Flow 时间网格约束（ADR-0014）：存量归一完成后自动加 CHECK，未归一则告警跳过
    if "time_spans" in table_names:
        ensure_time_span_grid_check()

    # Auth v2 模块自治迁移：users 表字段改造（追加 + 放松 NOT NULL）
    if "users" in table_names:
        ensure_auth_schema()

    # Auth v3 权限码切换: 一次性硬删 v2 旧码 (FLOW.PROJECT.* / SETTINGS.USER.* /
    # ASSET / DCC / AI.ANALYSIS 等), 必须在 seed 之前; 幂等, 跑过一次后 no-op.
    migrate_v2_to_v3_permissions()

    # user_preferences：新表由 create_all 自动建，此处仅补联合唯一索引（幂等）
    if "user_preferences" in table_names:
        with engine.begin() as conn:
            conn.execute(text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_user_pref_user_key "
                "ON user_preferences (user_id, key)"
            ))

    # Auth v4 策略表驱动 —— 以下三步顺序锁死, 任何调序都会启动崩或静默丢角色映射:
    #   1. migrate_v4_scope: 加列 (role_permissions.scope / permissions.is_active+supports_own_scope)
    #   2. sync_permissions_from_registry: 路由 registry → permissions 表 (写入依赖第 1 步新列;
    #      registry 在文件顶部 import api.v1 时已装满, 早于本函数执行)
    #   3. seed_auth_data: 角色 + 角色权限映射 (按 code 查 perm id, 依赖第 2 步已写入)
    migrate_v4_scope()
    sync_permissions_from_registry()

    # Auth v4 seed：5 个预置角色 + 角色权限映射（幂等；权限点已由 sync 自动注册）
    seed_auth_data()

    with engine.begin() as conn:
        seed_items = [
            {
                "id": str(uuid4()),
                "code": "PITCH",
                "name": "比稿",
                "name_en": "Pitch",
                "short_name": "Pitch",
                "sort": 1,
                "is_active": True,
                "is_system": True,
                "color": "#f97316",
            },
            {
                "id": str(uuid4()),
                "code": "CG",
                "name": "CG",
                "name_en": "CG",
                "short_name": "CG",
                "sort": 2,
                "is_active": True,
                "is_system": True,
                "color": "#0ea5e9",
            },
            {
                "id": str(uuid4()),
                "code": "TVC",
                "name": "TVC",
                "name_en": "TVC",
                "short_name": "TVC",
                "sort": 3,
                "is_active": True,
                "is_system": True,
                "color": "#22c55e",
            },
            {
                "id": str(uuid4()),
                "code": "OTHER",
                "name": "其他",
                "name_en": "Other",
                "short_name": "Other",
                "sort": 999,
                "is_active": True,
                "is_system": True,
                "color": "#6b7280",
            },
        ]

        for item in seed_items:
            conn.execute(
                text(
                    """
                    INSERT INTO project_type_categories
                        (id, code, name, name_en, short_name, sort, is_active, is_system, color)
                    SELECT
                        :id, :code, :name, :name_en, :short_name, :sort, :is_active, :is_system, :color
                    WHERE NOT EXISTS (
                        SELECT 1 FROM project_type_categories WHERE code = :code
                    )
                    """
                ),
                item,
            )

        other_type_id = conn.execute(
            text("SELECT id FROM project_type_categories WHERE code = 'OTHER' LIMIT 1")
        ).scalar()
        if other_type_id:
            conn.execute(
                text(
                    """
                    UPDATE projects
                    SET project_type_id = :other_type_id
                    WHERE project_type_id IS NULL
                    """
                ),
                {"other_type_id": other_type_id},
            )


def record_app_version() -> None:
    """启动时把当前 BUILD_INFO 追加到 app_versions 表 (按 build_uuid 幂等)

    职责: 仅 append, 已存在该 build_uuid 直接跳过, 永不更新
    场景: lifespan 启动钩子, 失败 warn 不阻断
    """
    from sqlmodel import Session, select

    with Session(engine) as session:
        existing = session.exec(
            select(AppVersion).where(AppVersion.build_uuid == BUILD_INFO.build_uuid)
        ).first()
        if existing is not None:
            return
        row = AppVersion(
            id=str(uuid4()),
            version=BUILD_INFO.version,
            build_uuid=BUILD_INFO.build_uuid,
            built_at=BUILD_INFO.built_at,
            git_commit=BUILD_INFO.git_commit,
        )
        session.add(row)
        session.commit()
        logger.info("应用版本档案已记录: %s (%s)", BUILD_INFO.version, BUILD_INFO.build_uuid)


setup_logging(service="forge_api", log_level=config.LOG_LEVEL)

db_connected = False
try:
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))

    SQLModel.metadata.create_all(bind=engine)

    try:
        run_lightweight_migrations()
    except Exception as migrate_error:
        logger.warning("数据库迁移检查失败: %s", migrate_error)

    try:
        init_system_tags()
    except Exception as seed_error:
        logger.warning("AdFlow 系统标签初始化失败: %s", seed_error)

    try:
        init_asset_tag_groups()
    except Exception as seed_error:
        logger.warning("Asset 默认标签组初始化失败: %s", seed_error)

    try:
        init_cn_holidays()
    except Exception as seed_error:
        logger.warning("法定节假日日历初始化失败: %s", seed_error)

    try:
        record_app_version()
    except Exception as version_error:
        logger.warning("应用版本档案写入失败: %s", version_error)

    logger.info("数据库连接成功并已初始化")
    db_connected = True
except Exception as exc:
    logger.error("数据库连接失败: %s", exc)
    db_connected = False


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Forge API 启动中")
    start_scheduler()

    # v4 守卫漏网检测: /api/v1 下未走 guarded_router 的裸路由打 warning (只警不断)
    # 豁免: /auth (登录注册链路手工管理) / /health (监控探活必须公开)
    #       /kidoo (C4D 直连约束, 同 pipeline_steps GET, 待 FORGE_API_KEYS)
    warn_unguarded_routes(
        app,
        exempt_prefixes=("/api/v1/auth", "/api/v1/health", "/api/v1/kidoo"),
    )

    # 存储后端探活: 失败不阻断启动 (开发期 NAS 可能未挂), 仅 warn
    # 生产环境需通过 /api/v1/health/storage 监控告警
    from forge_server.modules.storage.deps import get_storage
    try:
        storage = get_storage()
        if storage.healthcheck():
            logger.info("存储后端探活通过: %s", config.UPLOAD_ROOT)
        else:
            logger.warning("存储后端探活失败: %s (上传功能将不可用)", config.UPLOAD_ROOT)
    except Exception as exc:
        logger.warning("存储后端初始化异常: %s", exc)

    yield
    logger.info("Forge API 关闭中")
    shutdown_scheduler()


app = FastAPI(
    title="Forge API",
    description="Forge backend API",
    # 版本来源唯一: 根 VERSION + build-info.json (BUILD_INFO 进程级单例)
    version=BUILD_INFO.version,
    redirect_slashes=False,
    lifespan=lifespan,
)

app.add_middleware(LoggingMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(v1.router, prefix=API_V1_PREFIX)


# ============================================================
# 上传资源静态服务 (dev 模式)
# ------------------------------------------------------------
# - SERVE_UPLOADS_BY_FASTAPI=1: 由 FastAPI 直接挂 StaticFiles 服务 UPLOAD_ROOT
#   适用 dev (无 nginx) 或一体化部署
# - 0: 跳过, 由前置 nginx 通过 alias 直接读取 (生产推荐, 性能更优)
# check_dir=False 允许目录暂不存在 (NAS 未挂时不阻断启动, 访问时再 404)
# ============================================================
if config.SERVE_UPLOADS_BY_FASTAPI:
    app.mount(
        config.UPLOAD_URL_PREFIX,
        StaticFiles(directory=str(config.UPLOAD_ROOT), check_dir=False),
        name="uploads",
    )
    logger.info("FastAPI 已挂载 %s → %s", config.UPLOAD_URL_PREFIX, config.UPLOAD_ROOT)


@app.get("/")
def root():
    return {
        "name": "Forge API",
        "description": "Forge backend service",
        "versions": {"v1": API_V1_PREFIX},
        "docs": {"swagger": "/docs", "redoc": "/redoc"},
        "status": "running",
    }


@app.get(f"{API_V1_PREFIX}/health")
def health_check():
    return {
        "status": "healthy",
        "database": "connected" if db_connected else "disconnected",
        "api_v1": "active",
        "modules": ["system", "organization", "flow", "ai", "adflow"],
    }


@app.get(f"{API_V1_PREFIX}/health/storage")
def storage_health_check():
    """
    存储后端探活: 失败时返回 503, 适合监控/告警拉取
    场景: nginx upstream healthcheck / 蓝绿切换前置校验 / on-call 告警
    """
    from fastapi import Response
    from forge_server.modules.storage.deps import get_storage
    try:
        ok = get_storage().healthcheck()
    except Exception as exc:
        return Response(
            content=f'{{"status":"error","detail":"{exc}"}}',
            status_code=503,
            media_type="application/json",
        )
    if not ok:
        return Response(
            content=f'{{"status":"fail","root":"{config.UPLOAD_ROOT}"}}',
            status_code=503,
            media_type="application/json",
        )
    return {"status": "ok", "root": str(config.UPLOAD_ROOT)}


if __name__ == "__main__":
    import uvicorn

    logger.info("Forge API 服务启动")
    uvicorn.run(app, host="0.0.0.0", port=8000)
