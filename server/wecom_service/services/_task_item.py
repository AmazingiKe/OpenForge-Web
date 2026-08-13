"""
职责: WeComSyncTaskItem 批量写入助手
场景: 审批/部门/人员/假期同步完成后，把逐条明细一次性入库
可替换性: 内部可切换为 executemany / COPY，对外暴露保持不变
"""
from __future__ import annotations

from typing import Any, Dict, Iterable, List, Optional

from sqlalchemy.orm import Session

from forge_core.log_db import log_engine
from forge_core.logger import logger

from ..core.models import WeComSyncTaskItem


def _normalize(item: Dict[str, Any]) -> Dict[str, Any]:
    """
    清洗单条明细字段为 Model 可接受的形态

    status 不做白名单校验，各业务状态自行定义（如 new / updated / failed / skipped）
    仅做 lower + 长度裁剪，避免脏数据撑爆 VARCHAR(16)
    """
    status = str(item.get("status", "unknown")).lower()[:16]
    return {
        "item_id": str(item.get("item_id", ""))[:128],
        "status": status,
        "duration_ms": _coerce_float(item.get("duration_ms")),
        "error": _coerce_optional_str(item.get("error")),
        "payload": item.get("payload") or {},
    }


def _coerce_float(value: Any) -> Optional[float]:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _coerce_optional_str(value: Any) -> Optional[str]:
    if value is None:
        return None
    s = str(value)
    return s if s else None


def save_task_item(task_id: str, item: Dict[str, Any]) -> bool:
    """
    单条流式写入；用于"每处理一条就落一行"的场景

    失败时返回 False 并打日志，不抛异常，避免打断主任务循环。
    """
    try:
        with Session(log_engine) as session:
            session.add(WeComSyncTaskItem(task_id=task_id, **_normalize(item)))
            session.commit()
        return True
    except Exception as exc:
        logger.exception(
            "save_task_item failed: task_id={} item_id={} err={}",
            task_id, item.get("item_id"), exc,
        )
        return False


def save_task_items(task_id: str, items: Iterable[Dict[str, Any]]) -> int:
    """
    批量写入同步任务明细到 wecom_sync_task_item

    Args:
        task_id: 主任务 ID（对应 wecom_sync_task_log.task_id）
        items:   明细列表，每项约定字段：
                 - item_id (必填)
                 - status  (success / failed / skipped)
                 - duration_ms (可选)
                 - error       (可选)
                 - payload     (可选, dict)

    Returns:
        实际写入的记录数（0 表示空列表或失败，不抛错，只记日志）
    """
    items_list: List[Dict[str, Any]] = list(items)
    if not items_list:
        return 0

    try:
        with Session(log_engine) as session:
            rows = [
                WeComSyncTaskItem(task_id=task_id, **_normalize(it))
                for it in items_list
            ]
            session.add_all(rows)
            session.commit()
        return len(rows)
    except Exception as exc:
        # 明细写入失败不应阻塞主任务；降级只记日志，保证任务完整性
        logger.exception(
            "save_task_items failed: task_id={} count={} err={}",
            task_id, len(items_list), exc,
        )
        return 0
