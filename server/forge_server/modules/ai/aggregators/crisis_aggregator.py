# Forge AI Module - Crisis Aggregator
# 项目危机程度数据聚合，供 AI 危机分析任务使用

from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlmodel import Session, select

from forge_server.modules.flow.models import (
    WorkUnit,
    WorkKindCategory,
    TimeSpan,
    WorkTimeLink,
    Project,
    ProductionDetail,
    OutsourceDetail,
    InternalDetail,
    ExtraDetail,
)
from forge_server.modules.organization.models import User, UserRate
from forge_server.modules.ai.aggregators.flow_aggregator import _compute_work_unit_cost


def aggregate_crisis_data(
    session: Session,
    project_id: str,
) -> Optional[Dict[str, Any]]:
    """
    聚合单项目危机分析所需数据。
    包含：预算、已花费、起止日期、成本结构、制作环节拆分、外包占比等。
    """
    project = session.get(Project, project_id)
    if not project:
        return None

    units = list(session.exec(select(WorkUnit).where(WorkUnit.project_id == project_id)).all())
    if not units:
        return {
            "project": {
                "id": project.id,
                "code": project.code,
                "name": project.name,
                "budget": project.budget,
                "spent": project.spent,
                "start_date": project.start_date,
                "delivery_date": project.delivery_date,
            },
            "costs": {"production": 0, "outsource": 0, "internal": 0, "extra": 0, "total": 0},
            "production_breakdown": {"Shots": 0, "Assets": 0, "Concept": 0, "Other": 0},
            "outsource_pct_of_direct": 0,
        }

    unit_ids = [u.id for u in units]
    work_kind_ids = list({u.work_kind_id for u in units if u.work_kind_id})
    user_ids = list({u.owner_id for u in units if u.owner_id} | {u.assignee_id for u in units if u.assignee_id})

    kinds_map = {}
    if work_kind_ids:
        kinds = session.exec(select(WorkKindCategory).where(WorkKindCategory.id.in_(work_kind_ids))).all()
        kinds_map = {k.id: k for k in kinds}

    users_map = {}
    if user_ids:
        users = list(session.exec(select(User).where(User.id.in_(user_ids))).all())
        users_map = {u.id: u for u in users}

    links = list(session.exec(select(WorkTimeLink).where(WorkTimeLink.work_unit_id.in_(unit_ids))).all())
    span_ids = list({l.time_span_id for l in links})
    spans_list = []
    if span_ids:
        spans_list = list(session.exec(select(TimeSpan).where(TimeSpan.id.in_(span_ids))).all())
    spans_map = {s.id: s for s in spans_list}
    unit_spans: Dict[str, List] = {uid: [] for uid in unit_ids}
    for link in links:
        s = spans_map.get(link.time_span_id)
        if s:
            unit_spans[link.work_unit_id].append(s)

    code_to_units: Dict[str, List[str]] = {}
    for u in units:
        k = kinds_map.get(u.work_kind_id)
        if k and k.detail_table_code:
            c = k.detail_table_code
            if c not in code_to_units:
                code_to_units[c] = []
            code_to_units[c].append(u.id)

    details_map: Dict[str, dict] = {}
    for code, uids in code_to_units.items():
        if code == "PRODUCTION":
            for d in session.exec(select(ProductionDetail).where(ProductionDetail.work_unit_id.in_(uids))).all():
                details_map[d.work_unit_id] = d.model_dump()
        elif code == "OUTSOURCE":
            for d in session.exec(select(OutsourceDetail).where(OutsourceDetail.work_unit_id.in_(uids))).all():
                details_map[d.work_unit_id] = d.model_dump()
        elif code == "INTERNAL":
            for d in session.exec(select(InternalDetail).where(InternalDetail.work_unit_id.in_(uids))).all():
                details_map[d.work_unit_id] = d.model_dump()
        elif code == "EXTRA":
            for d in session.exec(select(ExtraDetail).where(ExtraDetail.work_unit_id.in_(uids))).all():
                details_map[d.work_unit_id] = d.model_dump()

    rates_list = list(session.exec(select(UserRate).where(UserRate.user_id.in_(list(users_map.keys())))))
    rates_map: Dict[str, List[dict]] = {}
    for r in rates_list:
        if r.user_id not in rates_map:
            rates_map[r.user_id] = []
        rates_map[r.user_id].append(r.model_dump())

    production_total = 0.0
    outsource_total = 0.0
    internal_total = 0.0
    extra_total = 0.0
    production_breakdown = {"Shots": 0.0, "Assets": 0.0, "Concept": 0.0, "Other": 0.0}

    for unit in units:
        detail = details_map.get(unit.id)
        spans = unit_spans.get(unit.id, [])
        assignee = users_map.get(unit.assignee_id) if unit.assignee_id else None
        kind = kinds_map.get(unit.work_kind_id)
        cost, cat = _compute_work_unit_cost(unit, detail, spans, assignee, rates_map, kind)

        if cat == "production":
            production_total += cost
            kind_name = (kind.name or "") if kind else ""
            if "镜头" in kind_name or "动画" in kind_name or "Shot" in kind_name:
                production_breakdown["Shots"] += cost
            elif "资产" in kind_name or "建模" in kind_name or "场景" in kind_name or "Asset" in kind_name:
                production_breakdown["Assets"] += cost
            elif "概念" in kind_name or "美术" in kind_name or "Concept" in kind_name:
                production_breakdown["Concept"] += cost
            else:
                production_breakdown["Other"] += cost
        elif cat == "outsource":
            outsource_total += cost
        elif cat == "internal":
            internal_total += cost
        elif cat == "extra":
            extra_total += cost

    total_direct = production_total + outsource_total + internal_total + extra_total
    outsource_pct = (outsource_total / total_direct * 100) if total_direct > 0 else 0
    income = project.budget or 0
    gross_margin = ((income - total_direct) / income * 100) if income > 0 else 0

    return {
        "project": {
            "id": project.id,
            "code": project.code,
            "name": project.name,
            "budget": project.budget,
            "spent": project.spent,
            "start_date": project.start_date,
            "delivery_date": project.delivery_date,
        },
        "costs": {
            "production": round(production_total, 2),
            "outsource": round(outsource_total, 2),
            "internal": round(internal_total, 2),
            "extra": round(extra_total, 2),
            "total": round(total_direct, 2),
        },
        "production_breakdown": {k: round(v, 2) for k, v in production_breakdown.items()},
        "outsource_pct_of_direct": round(outsource_pct, 1),
        "gross_margin_pct": round(gross_margin, 1),
        "income": income,
    }
