import asyncio
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import SQLModel

sys.path.append(str(Path(__file__).resolve().parent.parent))

from wecom_service.api.v1.router import router as v1_router
from wecom_service.core.bootstrap import run_startup_migrations
from wecom_service.core.config import settings
from wecom_service.core.database import engine
from forge_core.log_db import init_log_tables, run_log_db_migrations
from forge_core.logger import logger, setup_logging
from wecom_service.core.middleware import LoggingMiddleware
from wecom_service.services.approval_service import run_hourly_sync, run_nightly_backfill
from wecom_service.services.link_service import link_all_wecom_users
from wecom_service.services.sync_service import sync_all_departments, sync_all_users
from wecom_service.services.token_manager import manager
from wecom_service.services.vacation_service import sync_all_vacation_balances

setup_logging(service="wecom", log_level="INFO")

scheduler = BackgroundScheduler()

# 启动期任务状态，供 health 端点观测；status: pending / running / done / failed / timeout
# 关键路径 token_refresh 在 lifespan 同步等待，业务同步在后台任务跑
STARTUP_TOKEN_REFRESH_TIMEOUT_SECONDS = 15.0
startup_tasks_state: dict[str, dict[str, Any]] = {
    "token_refresh": {"status": "pending"},
    "vacation_sync": {"status": "pending"},
    "approval_sync": {"status": "pending"},
}
STARTUP_ERROR_MESSAGE_MAX_LEN = 200


async def _sync_department_links(department_result: dict) -> dict:
    logger.info("凌晨基础数据部门 link 补齐开始")
    if department_result.get("success"):
        result = {"success": True, "message": "department link synced"}
        logger.info("凌晨基础数据部门 link 补齐完成")
        return result

    result = {"success": False, "message": "department link skipped because department sync failed"}
    logger.warning("凌晨基础数据部门 link 补齐失败: %s", result["message"])
    return result


async def _sync_user_links(user_result: dict) -> dict:
    logger.info("凌晨基础数据人员组织 link 补齐开始")
    if user_result.get("success"):
        result = {"success": True, "message": "user link synced"}
        logger.info("凌晨基础数据人员组织 link 补齐完成")
        return result

    result = {"success": False, "message": "user link skipped because user sync failed"}
    logger.warning("凌晨基础数据人员组织 link 补齐失败: %s", result["message"])
    return result


async def sync_wecom_data() -> dict:
    logger.info("凌晨基础数据同步开始")

    try:
        department_result = await sync_all_departments(force=False)
        logger.info("凌晨基础数据部门同步完成: %s", department_result.get("message"))
    except Exception as exc:
        logger.error("凌晨基础数据部门同步失败: %s", exc, exc_info=True)
        department_result = {"success": False, "message": f"department sync crashed: {exc}"}

    try:
        department_link_result = await _sync_department_links(department_result)
    except Exception as exc:
        logger.error("凌晨基础数据部门 link 补齐失败: %s", exc, exc_info=True)
        department_link_result = {"success": False, "message": f"department link crashed: {exc}"}

    try:
        user_result = await sync_all_users(force=False)
        logger.info("凌晨基础数据人员同步完成: %s", user_result.get("message"))
    except Exception as exc:
        logger.error("凌晨基础数据人员同步失败: %s", exc, exc_info=True)
        user_result = {"success": False, "message": f"user sync crashed: {exc}"}

    try:
        user_link_result = await _sync_user_links(user_result)
    except Exception as exc:
        logger.error("凌晨基础数据人员组织 link 补齐失败: %s", exc, exc_info=True)
        user_link_result = {"success": False, "message": f"user link crashed: {exc}"}

    try:
        logger.info("凌晨基础数据身份关联开始")
        identity_link_data = await link_all_wecom_users(force=False)
        identity_link_result = {
            "success": True,
            "message": "identity link synced",
            "data": identity_link_data.to_dict(),
        }
        logger.info("凌晨基础数据身份关联完成")
    except Exception as exc:
        logger.error("凌晨基础数据身份关联失败: %s", exc, exc_info=True)
        identity_link_result = {"success": False, "message": f"identity link crashed: {exc}"}

    success = (
        bool(department_result.get("success"))
        and bool(department_link_result.get("success"))
        and bool(user_result.get("success"))
        and bool(user_link_result.get("success"))
        and bool(identity_link_result.get("success"))
    )
    message = "凌晨基础数据同步完成" if success else "凌晨基础数据同步部分失败"
    result = {
        "success": success,
        "message": message,
        "department_result": department_result,
        "department_link_result": department_link_result,
        "user_result": user_result,
        "user_link_result": user_link_result,
        "identity_link_result": identity_link_result,
    }
    logger.info("凌晨基础数据同步结束: %s", result["message"])
    return result


def _run_nightly_wecom_sync() -> None:
    try:
        result = asyncio.run(sync_wecom_data())
        logger.info("凌晨基础数据同步任务完成: %s", result.get("message"))
    except Exception as exc:
        logger.error("凌晨基础数据同步任务失败: %s", exc, exc_info=True)


def _run_hourly_approval_sync() -> None:
    try:
        result = asyncio.run(run_hourly_sync())
        logger.info("小时审批详情同步完成: %s", result.get("message"))
    except Exception as exc:
        logger.error("小时审批详情同步失败: %s", exc, exc_info=True)


def _run_hourly_vacation_sync() -> None:
    logger.info("假期余额同步开始")
    try:
        result = asyncio.run(sync_all_vacation_balances())
        logger.info("假期余额同步完成: %s", result.get("message"))
    except Exception as exc:
        logger.error("假期余额同步失败: %s", exc, exc_info=True)


def _run_nightly_approval_backfill() -> None:
    try:
        result = asyncio.run(run_nightly_backfill())
        logger.info("凌晨审批详情补偿完成: %s", result.get("message"))
    except Exception as exc:
        logger.error("凌晨审批详情补偿失败: %s", exc, exc_info=True)


async def _run_background_initial_syncs() -> None:
    """非关键路径业务同步：后台异步执行，不阻塞 lifespan startup

    分钟级耗时；失败不影响存活，但 health 端点能看到 status=failed
    """
    bg_jobs = [
        ("vacation_sync", _run_hourly_vacation_sync),
        ("approval_sync", _run_hourly_approval_sync),
    ]
    for name, fn in bg_jobs:
        startup_tasks_state[name] = {"status": "running"}
        try:
            await asyncio.to_thread(fn)
            startup_tasks_state[name] = {"status": "done"}
        except Exception as exc:
            logger.error("启动后台同步任务 %s 失败: %s", name, exc, exc_info=True)
            startup_tasks_state[name] = {
                "status": "failed",
                "error": str(exc)[:STARTUP_ERROR_MESSAGE_MAX_LEN],
            }


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("企业微信服务启动中...")

    logger.info("初始化业务数据库...")
    try:
        SQLModel.metadata.create_all(engine)
    except Exception as exc:
        logger.error("业务数据库初始化失败: %s", exc, exc_info=True)

    logger.info("初始化日志库表...")
    try:
        init_log_tables()
        run_log_db_migrations()
        logger.info("日志库表初始化完成")
    except Exception as exc:
        logger.error("日志库表初始化失败: %s", exc, exc_info=True)

    logger.info("启动PSQL自检")
    try:
        run_startup_migrations()
        logger.info("自检完成")
    except Exception as exc:
        logger.warning("自检失败: %s", exc)

    logger.info("启动定时调度器...")
    scheduler.add_job(manager.check_and_refresh_token, "interval", hours=1, id="refresh_token")
    scheduler.add_job(
        _run_nightly_wecom_sync,
        "cron",
        hour=3,
        minute=0,
        id="wecom_base_sync_nightly",
    )
    scheduler.add_job(
        _run_hourly_vacation_sync,
        "interval",
        hours=1,
        id="vacation_sync_hourly",
    )
    scheduler.add_job(
        _run_hourly_approval_sync,
        "interval",
        hours=1,
        id="approval_detail_sync_hourly",
    )
    scheduler.add_job(
        _run_nightly_approval_backfill,
        "cron",
        hour=4,
        minute=0,
        id="approval_detail_sync_nightly",
    )
    scheduler.start()

    # 关键路径：同步刷 token（秒级），保证端口绑定即业务可用
    logger.info("启动时刷新 token（关键路径，timeout=%ss）...", STARTUP_TOKEN_REFRESH_TIMEOUT_SECONDS)
    startup_tasks_state["token_refresh"] = {"status": "running"}
    try:
        await asyncio.wait_for(
            asyncio.to_thread(manager.check_and_refresh_token),
            timeout=STARTUP_TOKEN_REFRESH_TIMEOUT_SECONDS,
        )
        startup_tasks_state["token_refresh"] = {"status": "done"}
    except asyncio.TimeoutError:
        logger.warning("启动 token 刷新超时，依赖 scheduler 每小时兜底")
        startup_tasks_state["token_refresh"] = {"status": "timeout"}
    except Exception as exc:
        logger.error("启动 token 刷新失败: %s", exc, exc_info=True)
        startup_tasks_state["token_refresh"] = {
            "status": "failed",
            "error": str(exc)[:STARTUP_ERROR_MESSAGE_MAX_LEN],
        }

    # 非关键路径：业务数据同步后台跑，不阻塞 lifespan
    logger.info("调度业务数据同步（后台异步执行）...")
    app.state.startup_bg_task = asyncio.create_task(_run_background_initial_syncs())

    yield

    logger.info("关闭调度器...")
    scheduler.shutdown()


app = FastAPI(
    lifespan=lifespan,
    title="企业微信后台控制 API",
    version="0.6.0",
    description="企业微信同步与查询服务",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(LoggingMiddleware)
app.include_router(v1_router, prefix="/api/v1")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=settings.WECOM_PORT)
