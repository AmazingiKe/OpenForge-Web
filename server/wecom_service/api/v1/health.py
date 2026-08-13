"""
[职责] wecom_service 自身健康检查端点
[场景] 部署后探活 / 监控告警 / 负载均衡 / push.py 末尾健康验证
[可替换性] 检查项集中在 _check_* 函数，新增/调整只改本模块

设计要点:
- 无鉴权: 探活端点必须可被外部匿名访问，避免凭证管理负担
- 自身检查: 不再代理外部 WECHAT_SERVER_API_URL（旧实现遗留），改为检查
  wecom_service 自身可用性（db 连接 / 调度器状态 / token 时效）
- 子项隔离: 任一子检查异常不影响其他项；统一汇总后给整体 status
"""
import time
from datetime import datetime
from typing import Any

from fastapi import APIRouter, status
from sqlmodel import Session, select

from ...core.database import engine
from ...core.models import TokenStatus, WeComToken

router = APIRouter()

# 服务启动时间戳，用于 uptime 计算
START_TIME = time.time()
# DB 错误信息的截断长度（防止异常 traceback 灌爆响应体）
ERROR_MESSAGE_MAX_LEN = 200


def _check_database() -> dict[str, Any]:
    """通过查 WeComToken 表确认数据库可达 + 表存在"""
    try:
        with Session(engine) as session:
            # 任意查询都行；select limit 1 比 count(*) 轻
            session.exec(select(WeComToken).limit(1)).first()
        return {"status": "ok"}
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "fail",
            "error": str(exc)[:ERROR_MESSAGE_MAX_LEN],
        }


def _check_token_freshness() -> dict[str, Any]:
    """检查是否至少有一个 ACTIVE 且未过期的 Token

    stale（已过期）不算 service 挂了；仅作为业务可用性指标返回，
    不影响整体 healthy 判定（token 由 scheduler 周期刷新）
    """
    try:
        with Session(engine) as session:
            now = datetime.now()
            tokens = session.exec(
                select(WeComToken).where(WeComToken.status == TokenStatus.ACTIVE)
            ).all()
            fresh = [t for t in tokens if t.expires_at and t.expires_at > now]
            return {
                "status": "ok" if fresh else "stale",
                "active_count": len(fresh),
                "total_count": len(tokens),
            }
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "fail",
            "error": str(exc)[:ERROR_MESSAGE_MAX_LEN],
        }


def _check_scheduler() -> dict[str, Any]:
    """检查 BackgroundScheduler 是否在跑

    用 lazy import 避免与 main.py 的循环依赖（main → router → health → main）
    """
    try:
        from wecom_service.main import scheduler  # noqa: PLC0415
        return {
            "status": "running" if scheduler.running else "stopped",
            "jobs": len(scheduler.get_jobs()),
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "unknown",
            "error": str(exc)[:ERROR_MESSAGE_MAX_LEN],
        }


def _check_startup_tasks() -> dict[str, Any]:
    """暴露启动期任务状态（token_refresh / vacation_sync / approval_sync）

    仅观测用，不参与 healthy 判定；运维可据此判断启动后台任务是否完成或失败
    """
    try:
        from wecom_service.main import startup_tasks_state  # noqa: PLC0415
        return {"status": "ok", "tasks": dict(startup_tasks_state)}
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "unknown",
            "error": str(exc)[:ERROR_MESSAGE_MAX_LEN],
        }


@router.get("/", status_code=status.HTTP_200_OK)
async def health_check() -> dict[str, Any]:
    """服务健康检查 (无鉴权)

    返回结构:
        status: healthy | degraded
        service: 服务名
        uptime_seconds: 已运行秒数
        checks.database: db 可达性
        checks.scheduler: 调度器状态
        checks.wecom_token: token 时效（业务指标，不参与整体判定）
        checks.startup_tasks: 启动期任务状态（观测用，不参与整体判定）
    """
    db = _check_database()
    scheduler_state = _check_scheduler()
    token = _check_token_freshness()
    startup = _check_startup_tasks()

    # healthy 判据: db 可达 + scheduler 在跑（业务最低底线）
    is_healthy = db["status"] == "ok" and scheduler_state["status"] == "running"

    return {
        "status": "healthy" if is_healthy else "degraded",
        "service": "wecom_service",
        "uptime_seconds": int(time.time() - START_TIME),
        "checks": {
            "database": db,
            "scheduler": scheduler_state,
            "wecom_token": token,
            "startup_tasks": startup,
        },
    }
