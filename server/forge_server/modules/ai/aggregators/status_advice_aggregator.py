# Forge AI Module - Status Advice Aggregator
# 按 user_id + week_start 聚合本周负荷与任务摘要，供状态面板 AI 建议使用

from datetime import date, datetime, timedelta
from typing import Any, Dict, List

from sqlmodel import Session, select

from forge_server.modules.flow.models import (
    WorkUnit,
    TimeSpan,
    WorkTimeLink,
    Project,
)
from forge_server.modules.flow.time_granularity import span_days


def get_user_ids_with_work_in_week(
    session: Session,
    week_start: date,
) -> List[str]:
    """返回本周有排期/任务数据的 assignee_id 列表（去重），供定时任务筛选用户。"""
    week_start_dt = _week_start_dt(week_start)
    week_end_dt = week_start_dt + timedelta(days=7)
    # 有 TimeSpan 与本周交集的 WorkUnit 的 assignee_id
    links = list(session.exec(select(WorkTimeLink)).all())
    if not links:
        return []
    span_ids = list({l.time_span_id for l in links})
    spans_list = list(
        session.exec(
            select(TimeSpan).where(
                TimeSpan.id.in_(span_ids),
                TimeSpan.start_at < week_end_dt,
                TimeSpan.end_at > week_start_dt,
            )
        ).all()
    )
    if not spans_list:
        return []
    span_ids_in_week = {s.id for s in spans_list}
    unit_ids = list(
        {
            l.work_unit_id
            for l in links
            if l.time_span_id in span_ids_in_week
        }
    )
    if not unit_ids:
        return []
    units = list(
        session.exec(select(WorkUnit).where(WorkUnit.id.in_(unit_ids))).all()
    )
    return list({u.assignee_id for u in units if u.assignee_id})


def _week_start_dt(week_start: date) -> datetime:
    """周一 0 点"""
    return datetime(week_start.year, week_start.month, week_start.day, 0, 0, 0)


def _overlaps_week(
    span_start: datetime,
    span_end: datetime,
    week_start_dt: datetime,
    week_end_dt: datetime,
) -> bool:
    """排期片段是否与本周有交集"""
    return span_start < week_end_dt and span_end > week_start_dt


def _overlaps_day(
    span_start: datetime,
    span_end: datetime,
    day_start: datetime,
    day_end: datetime,
) -> bool:
    """排期片段是否与某天有交集"""
    return span_start < day_end and span_end > day_start


def aggregate_status_advice_context(
    session: Session,
    user_id: str,
    week_start: date,
) -> Dict[str, Any]:
    """
    聚合指定用户、指定周（周一为起）的负荷与任务摘要，与前端 personalStats 口径对齐。
    返回：daily_scores, weekly_load_score, energy_status, active_project_names, task_summary
    """
    week_start_dt = _week_start_dt(week_start)
    week_end_dt = week_start_dt + timedelta(days=7)
    week_end_date = week_start + timedelta(days=6)  # 周日，用于截止压力

    # 1. 该用户本周有排期的 work_units
    units = list(
        session.exec(
            select(WorkUnit).where(
                WorkUnit.assignee_id == user_id,
                WorkUnit.is_active == True,
            )
        ).all()
    )
    if not units:
        return {
            "user_id": user_id,
            "week_start": week_start.isoformat(),
            "daily_scores": [0] * 7,
            "weekly_load_score": 0.0,
            "energy_status": "Balanced",
            "active_project_names": [],
            "task_summary": {"total": 0, "urgent": 0},
        }

    unit_ids = [u.id for u in units]
    links = list(
        session.exec(
            select(WorkTimeLink).where(
                WorkTimeLink.work_unit_id.in_(unit_ids),
                WorkTimeLink.is_active == True,
            )
        ).all()
    )
    span_ids = list({l.time_span_id for l in links})
    if not span_ids:
        return {
            "user_id": user_id,
            "week_start": week_start.isoformat(),
            "daily_scores": [0] * 7,
            "weekly_load_score": 0.0,
            "energy_status": "Balanced",
            "active_project_names": [],
            "task_summary": {"total": 0, "urgent": 0},
        }

    spans_list = list(
        session.exec(select(TimeSpan).where(TimeSpan.id.in_(span_ids))).all()
    )
    spans_map = {s.id: s for s in spans_list}
    unit_span_ids: Dict[str, List[str]] = {}
    for link in links:
        if link.work_unit_id not in unit_span_ids:
            unit_span_ids[link.work_unit_id] = []
        unit_span_ids[link.work_unit_id].append(link.time_span_id)

    # 2. 每个 unit 的总排期天数（与前端 getTaskDuration 对齐：全部 span 逐段求和）
    unit_duration_days: Dict[str, float] = {}
    unit_spans: Dict[str, List[TimeSpan]] = {}
    for uid in unit_ids:
        sid_list = unit_span_ids.get(uid, [])
        unit_spans[uid] = [spans_map[sid] for sid in sid_list if sid in spans_map]
        # 确定性排序：link 查询无 order_by，按段开始时刻排序保证结果可复现
        unit_spans[uid].sort(key=lambda s: (s.start_at, s.end_at, s.id))
        # 排期天数走半天槽位制单元计数（ADR-0014）
        total_days = 0.0
        for s in unit_spans[uid]:
            if s.start_at and s.end_at:
                total_days += span_days(s.start_at, s.end_at)
        if total_days <= 0:
            # 防御：退化段（历史脏数据）兜底半天，避免下方 1/duration 除零
            total_days = 0.5
        unit_duration_days[uid] = total_days

    # 3. 每日负荷：与前端 getWorkloadOnDay 一致，当天落在任务区间内则贡献 1/duration_days
    daily_loads = [0.0] * 7
    for i in range(7):
        day_start = week_start_dt + timedelta(days=i)
        day_end = day_start + timedelta(days=1)
        for uid in unit_ids:
            dur = unit_duration_days.get(uid, 0.5)
            for s in unit_spans.get(uid, []):
                if s.start_at and s.end_at and _overlaps_day(
                    s.start_at, s.end_at, day_start, day_end
                ):
                    daily_loads[i] += 1.0 / dur
                    break

    def clamp(v: float, lo: float, hi: float) -> float:
        return max(lo, min(hi, v))

    daily_scores = [
        int(clamp(round(load * 100), 0, 180)) for load in daily_loads
    ]
    working_days = 5
    weekly_load_score = (
        sum(daily_scores[:working_days]) / working_days
        if working_days else 0.0
    )

    # 4. 精力状态：与前端 energyStatus 一致
    weekday_scores = daily_scores[:5]
    high_load_days = sum(1 for s in weekday_scores if s >= 150)
    tight_days = sum(1 for s in weekday_scores if s >= 115)
    very_low_days = sum(1 for s in weekday_scores if s <= 25)
    if high_load_days >= 3:
        energy_status = "Risk"
    elif high_load_days >= 1 or tight_days >= 3 or weekly_load_score >= 120:
        energy_status = "Tight"
    else:
        energy_status = "Balanced"

    # 5. 本周涉及的项目名称
    project_ids = list({u.project_id for u in units if u.project_id})
    projects_map: Dict[str, Project] = {}
    if project_ids:
        for p in session.exec(
            select(Project).where(Project.id.in_(project_ids))
        ).all():
            projects_map[p.id] = p
    active_project_names = [
        projects_map[pid].name
        for pid in project_ids
        if pid in projects_map
    ]

    # 6. 任务摘要：本周任务数、临近截止未交付数（截止距周末 ≤1.5 天且非 DELIVERED）
    weekly_units = []
    for u in units:
        spans = unit_spans.get(u.id, [])
        if not spans:
            continue
        span_start = min(s.start_at for s in spans if s.start_at)
        span_end = max(s.end_at for s in spans if s.end_at)
        if not _overlaps_week(
            span_start, span_end, week_start_dt, week_end_dt
        ):
            continue
        weekly_units.append((u, span_end))

    task_total = len(weekly_units)
    week_end_dt_sat = week_start_dt + timedelta(days=6)
    urgent_threshold = week_end_dt_sat + timedelta(days=1.5)
    urgent = 0
    for u, deadline in weekly_units:
        if u.status_id != "DELIVERED" and deadline <= urgent_threshold:
            urgent += 1

    return {
        "user_id": user_id,
        "week_start": week_start.isoformat(),
        "daily_scores": daily_scores,
        "weekly_load_score": round(weekly_load_score, 2),
        "energy_status": energy_status,
        "active_project_names": active_project_names,
        "task_summary": {"total": task_total, "urgent": urgent},
    }
