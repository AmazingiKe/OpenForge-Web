# Forge Tasks - Scheduler
# APScheduler 定时任务调度器

from datetime import date, timedelta

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlmodel import Session

from forge_server.core.database import engine
from forge_core.logger import logger
from forge_server.modules.ai.tasks.status_advice_job import run_status_advice_for_week

# 创建调度器实例
scheduler = AsyncIOScheduler()


async def _job_status_advice():
    """每 12 小时：为本周有排期的用户生成状态面板 AI 建议并写入 DB"""
    today = date.today()
    week_start = today - timedelta(days=today.weekday())  # 周一
    try:
        with Session(engine) as session:
            await run_status_advice_for_week(session, week_start)
    except Exception as e:
        logger.exception("定时任务 status_advice 执行失败: %s", e)


def start_scheduler():
    """启动定时任务调度器"""
    try:
        # 每 12 小时执行一次状态面板 AI 建议
        scheduler.add_job(
            _job_status_advice,
            "interval",
            hours=12,
            id="status_advice_12h",
            replace_existing=True,
        )
        scheduler.start()
        logger.info("定时任务调度器已启动（含 status_advice 每 12 小时）")
    except Exception as e:
        logger.error(f"启动调度器失败: {str(e)}", exc_info=True)


def shutdown_scheduler():
    """关闭定时任务调度器"""
    try:
        if scheduler.running:
            scheduler.shutdown()
            logger.info("定时任务调度器已关闭")
    except Exception as e:
        logger.error(f"关闭调度器失败: {str(e)}", exc_info=True)
