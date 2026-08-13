from typing import List, Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.flow.schemas import (
    BatchWorkUnitTimeSpansRequest,
    BatchWorkUnitTimeSpansRangeRequest,
    WorkUnitTimeSpansSummary,
)
from forge_server.modules.flow.services.time_span_service import TimeSpanService

# v4 资源声明式: 批量读查询是 POST 形态, 需 action="VIEW" 覆写 (默认 POST→EDIT 会挡掉只读角色)
router = guarded_router("FLOW.TIMELINE", label="时间线")


class DistributeOverlapsRequest(BaseModel):
    assignee_id: str
    task_ids: List[str]


class OverlapDetectionRequest(BaseModel):
    assignee_id: str
    task_ids: Optional[List[str]] = None


@router.post("/batch-by-work-units", response_model=List[WorkUnitTimeSpansSummary], action="VIEW")
def batch_get_time_spans_by_work_units(
    request: BatchWorkUnitTimeSpansRequest,
    session: Session = Depends(get_session),
):
    """
    批量获取一组 work unit 的全部时间片与聚合摘要。
    该接口仅查询 work_time_links 与 time_spans，避免复用全量 work_units 聚合接口。
    """
    work_unit_ids = [
        work_unit_id.strip()
        for work_unit_id in request.work_unit_ids
        if work_unit_id and work_unit_id.strip()
    ]
    work_unit_ids = list(dict.fromkeys(work_unit_ids))
    if not work_unit_ids:
        raise HTTPException(status_code=400, detail="work_unit_ids 不能为空")
    if len(work_unit_ids) > 1000:
        raise HTTPException(status_code=400, detail="单次最多查询 1000 个 work unit")

    service = TimeSpanService(session)
    return service.get_batch_time_spans_for_work_units(
        work_unit_ids=work_unit_ids,
        include_inactive=request.include_inactive,
    )


@router.post("/batch-by-work-units-in-range", response_model=List[WorkUnitTimeSpansSummary], action="VIEW")
def batch_get_time_spans_by_work_units_in_range(
    request: BatchWorkUnitTimeSpansRangeRequest,
    session: Session = Depends(get_session),
):
    """
    批量获取一组 work unit 在指定时间窗口内相交的时间片与聚合摘要。
    只返回与 [start_at, end_at) 相交的 span。
    """
    work_unit_ids = [
        work_unit_id.strip()
        for work_unit_id in request.work_unit_ids
        if work_unit_id and work_unit_id.strip()
    ]
    work_unit_ids = list(dict.fromkeys(work_unit_ids))
    if not work_unit_ids:
        raise HTTPException(status_code=400, detail="work_unit_ids 不能为空")
    if len(work_unit_ids) > 1000:
        raise HTTPException(status_code=400, detail="单次最多查询 1000 个 work unit")
    if request.end_at <= request.start_at:
        raise HTTPException(status_code=400, detail="end_at 必须晚于 start_at")

    service = TimeSpanService(session)
    return service.get_batch_time_spans_for_work_units(
        work_unit_ids=work_unit_ids,
        include_inactive=request.include_inactive,
        range_start=request.start_at,
        range_end=request.end_at,
    )


@router.post("/detect-overlaps", action="VIEW")
def detect_overlaps(
    request: OverlapDetectionRequest,
    session: Session = Depends(get_session),
):
    service = TimeSpanService(session)
    tasks = service.get_overlapping_tasks_for_user(
        request.assignee_id,
        request.task_ids,
    )
    overlaps = service.detect_overlaps(tasks)

    return {
        "tasks": [
            {
                "work_unit_id": task["work_unit_id"],
                "work_unit_name": task["work_unit_name"],
                "time_span_id": task["time_span_id"],
                "start_at": task["start_at"].isoformat() if hasattr(task["start_at"], "isoformat") else task["start_at"],
                "end_at": task["end_at"].isoformat() if hasattr(task["end_at"], "isoformat") else task["end_at"],
            }
            for task in tasks
        ],
        "overlaps": [
            {
                "task_1": overlap[0],
                "task_2": overlap[1],
                "overlap_start": overlap[2].isoformat(),
                "overlap_end": overlap[3].isoformat(),
                "overlap_days": (overlap[3] - overlap[2]).days,
            }
            for overlap in overlaps
        ],
    }


@router.post("/distribute-overlaps")
def distribute_overlaps(
    request: DistributeOverlapsRequest,
    session: Session = Depends(get_session),
):
    if len(request.task_ids) < 2:
        raise HTTPException(status_code=400, detail="至少需要选择 2 个任务进行平分")

    service = TimeSpanService(session)
    result = service.distribute_overlaps(
        request.assignee_id,
        request.task_ids,
    )

    if not result["success"]:
        raise HTTPException(status_code=400, detail=result.get("message", "平分失败"))

    return result
