# Forge AI Module - 状态面板 AI 建议定时任务
# 每 12 小时为「本周有数据的用户」生成建议并写入 DB

from datetime import date, datetime

from sqlmodel import Session

from forge_core.logger import logger
from forge_server.modules.ai.aggregators import (
    get_user_ids_with_work_in_week,
)
from forge_server.modules.ai.models import StatusAdviceResult
from forge_server.modules.ai.schemas import AITaskRequest, AITaskType
from forge_server.modules.ai.tasks import TaskRouter


async def run_status_advice_for_week(
    session: Session,
    week_start: date,
    provider: str | None = None,
    model: str | None = None,
) -> None:
    """
    为指定周（周一为起）下「本周有排期/任务数据的用户」生成状态建议并写入 ai_flow_status_advice_results。
    单用户失败不影响其他用户。
    """
    user_ids = get_user_ids_with_work_in_week(session, week_start)
    if not user_ids:
        logger.info("status_advice: 本周无用户有排期，跳过 week_start=%s", week_start)
        return

    router = TaskRouter()
    week_start_str = week_start.isoformat()
    for user_id in user_ids:
        try:
            req = AITaskRequest(
                task_type=AITaskType.STATUS_ADVICE,
                context={"user_id": user_id, "week_start": week_start_str},
                provider=provider,
                model=model,
            )
            result = await router.run(req, session)
            content = result.get("content") or ""
            tone = result.get("tone") or "positive"
            row = StatusAdviceResult(
                user_id=user_id,
                week_start=week_start,
                provider=result.get("provider", ""),
                model=result.get("model", ""),
                content=content,
                tone=tone,
                usage=result.get("usage"),
            )
            session.add(row)
            session.commit()
            logger.info(
                "status_advice: 已写入 user_id=%s week_start=%s",
                user_id,
                week_start_str,
            )
        except Exception as e:
            logger.warning(
                "status_advice: user_id=%s week_start=%s 失败: %s",
                user_id,
                week_start_str,
                e,
                exc_info=True,
            )
            session.rollback()
