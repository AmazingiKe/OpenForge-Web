# Forge AI Module - Flow Aggregator
# 流水数据聚合，供 AI 流水分析任务使用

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
from forge_server.modules.flow.time_granularity import span_days
from forge_server.modules.organization.models import User, UserRate
from forge_server.modules.organization.models import Vendor


def _get_rate_for_date(user_id: str, date_str: str, rates_map: Dict[str, List[dict]]) -> float:
    """根据用户和日期获取有效费率"""
    rates = rates_map.get(user_id, [])
    if not rates:
        return 0.0
    try:
        target = datetime.fromisoformat(date_str.replace("Z", "+00:00")) if "T" in date_str else datetime.strptime(date_str[:10], "%Y-%m-%d")
    except Exception:
        return rates[0].get("rate", 0.0) if rates else 0.0

    for r in sorted(rates, key=lambda x: x.get("effective_from", ""), reverse=True):
        eff_from = r.get("effective_from")
        eff_to = r.get("effective_to")
        if not eff_from:
            continue
        try:
            from_d = datetime.strptime(eff_from[:10], "%Y-%m-%d")
            if target < from_d:
                continue
            if eff_to:
                to_d = datetime.strptime(eff_to[:10], "%Y-%m-%d")
                if target > to_d:
                    continue
            return float(r.get("rate", 0))
        except Exception:
            continue
    return 0.0


def _compute_work_unit_cost(
    unit: WorkUnit,
    detail: Optional[dict],
    spans: List[TimeSpan],
    assignee: Optional[User],
    rates_map: Dict[str, List[dict]],
    kind: Optional[WorkKindCategory],
) -> tuple:
    """
    计算单任务成本，返回 (cost, category)。
    category: production | outsource | internal | extra
    
    R3: 成本计算规则文档
    =====================
    
    1. OUTSOURCE（外包）:
       - 计算公式: quantity × unit_price
       - 数据来源: OutsourceDetail.quantity, OutsourceDetail.unit_price
    
    2. EXTRA（额外开支）:
       - 计算公式: 直接使用 amount 字段
       - 数据来源: ExtraDetail.amount
    
    3. PRODUCTION（制作）:
       - 计算公式: TimeSpan总天数 × 执行人日费率
       - 必要条件: 必须有 assignee 和 TimeSpan
       - 无 TimeSpan 时: 成本 = 0
    
    4. INTERNAL（内部事务）:
       - 计算公式: 与 PRODUCTION 相同（TimeSpan总天数 × 费率）
       - 必要条件: 必须有 assignee 和 TimeSpan
       - 无 TimeSpan 时: 成本 = 0
       - 内部事务时间仅来自 TimeSpan，不使用 detail 时间字段
       - 业务含义: 会议等事务按实际占用的排期时间计费
    """
    detail_code = (kind.detail_table_code or "") if kind else ""

    # 外包：quantity * unit_price
    if detail and "unit_price" in detail and "quantity" in detail:
        cost = float(detail.get("quantity", 0) or 0) * float(detail.get("unit_price", 0) or 0)
        return (cost, "outsource")

    # 额外开支：quantity * unit_price
    if detail and "unit_price" in detail and "quantity" in detail:
        cost = float(detail.get("quantity", 0) or 0) * float(detail.get("unit_price", 0) or 0)
        return (cost, "extra")

    # 兼容旧数据或直接传入 amount 的情况
    if detail and "amount" in detail:
        return (float(detail.get("amount", 0) or 0), "extra")

    # 制作 / 内部事务：时间 × 费率
    # R3: 必须同时有 assignee 和 TimeSpan 才能计算成本
    user = assignee
    if not user or not spans:
        return (0.0, "production" if "PRODUCTION" in (detail_code or "") else "internal")

    # R3: 逐段计费——每段天数 × 该段开始日费率，跨调薪日的段各按各的费率（对齐前端 costing）
    # 天数走半天槽位制单元计数（ADR-0014），根除秒差除法丢半天/多算一天
    cost = 0.0
    for s in spans:
        if s.start_at and s.end_at:
            delta = span_days(s.start_at, s.end_at)
            if delta > 0:
                rate = _get_rate_for_date(user.id, s.start_at.isoformat(), rates_map)
                cost += delta * rate

    if "PRODUCTION" in (detail_code or ""):
        return (cost, "production")
    if "INTERNAL" in (detail_code or ""):
        return (cost, "internal")
    return (cost, "production")


def _parse_date(s: str):
    """Parse YYYY-MM-DD or ISO string to datetime for comparison."""
    s = (s or "").strip()
    if not s:
        return None
    try:
        if "T" in s:
            return datetime.fromisoformat(s.replace("Z", "+00:00"))
        return datetime.strptime(s[:10], "%Y-%m-%d")
    except Exception:
        return None


def aggregate_flow_data(
    session: Session,
    project_id: Optional[str] = None,
    date_range: Optional[tuple[str, str]] = None,
) -> Dict[str, Any]:
    """
    聚合流水数据，供 AI 分析。
    project_id: 可选，指定则只聚合该项目
    date_range: 可选 (start, end)，过滤时间范围内的任务（按 time_spans 重叠判断，EXTRA 与其它类型一致）
    """
    query = select(WorkUnit)
    if project_id:
        query = query.where(WorkUnit.project_id == project_id)
    units = list(session.exec(query).all())
    if not units:
        return {"income": 0, "costs": {}, "top_projects": [], "outsource_by_vendor": [], "projects": []}

    unit_ids = [u.id for u in units]
    work_kind_ids = list({u.work_kind_id for u in units if u.work_kind_id})
    project_ids = list({u.project_id for u in units if u.project_id})
    user_ids = list({u.owner_id for u in units if u.owner_id} | {u.assignee_id for u in units if u.assignee_id})

    kinds_map = {}
    if work_kind_ids:
        kinds = session.exec(select(WorkKindCategory).where(WorkKindCategory.id.in_(work_kind_ids))).all()
        kinds_map = {k.id: k for k in kinds}

    projects = []
    if project_ids:
        projects = list(session.exec(select(Project).where(Project.id.in_(project_ids))).all())
    projects_map = {p.id: p for p in projects}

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
    # 确定性排序：link 查询无 order_by，按段开始时刻排序保证聚合结果可复现
    for span_list in unit_spans.values():
        span_list.sort(key=lambda s: (s.start_at, s.end_at, s.id))

    # date_range: 只保留在时间范围内有 time_span 重叠的任务（EXTRA 与其它类型统一按 time_spans）
    if date_range and len(date_range) >= 2:
        start_d = _parse_date(str(date_range[0]))
        end_d = _parse_date(str(date_range[1]))
        if start_d is not None and end_d is not None:
            def overlaps(span: TimeSpan) -> bool:
                if not span.start_at or not span.end_at:
                    return False
                return span.start_at <= end_d and span.end_at >= start_d

            units = [u for u in units if unit_spans.get(u.id) and any(overlaps(s) for s in unit_spans[u.id])]
            if not units:
                return {"income": 0, "costs": {}, "top_projects": [], "outsource_by_vendor": [], "projects": []}
            unit_ids = [u.id for u in units]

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

    all_user_ids = list(users_map.keys())
    rates_list = []
    if all_user_ids:
        rates_list = list(session.exec(select(UserRate).where(UserRate.user_id.in_(all_user_ids))))
    rates_map: Dict[str, List[dict]] = {}
    for r in rates_list:
        if r.user_id not in rates_map:
            rates_map[r.user_id] = []
        rates_map[r.user_id].append(r.model_dump())

    vendor_ids = list({d.get("vendor_id") for d in details_map.values() if d.get("vendor_id")})
    vendors_map = {}
    if vendor_ids:
        vendors = list(session.exec(select(Vendor).where(Vendor.id.in_(vendor_ids))).all())
        vendors_map = {v.id: v for v in vendors}

    production_total = 0.0
    outsource_total = 0.0
    internal_total = 0.0
    extra_total = 0.0
    project_costs: Dict[str, float] = {}
    vendor_costs: Dict[str, float] = {}

    for unit in units:
        detail = details_map.get(unit.id)
        spans = unit_spans.get(unit.id, [])
        assignee = users_map.get(unit.assignee_id) if unit.assignee_id else None
        kind = kinds_map.get(unit.work_kind_id)
        cost, cat = _compute_work_unit_cost(unit, detail, spans, assignee, rates_map, kind)

        if unit.project_id:
            project_costs[unit.project_id] = project_costs.get(unit.project_id, 0) + cost
        if cat == "production":
            production_total += cost
        elif cat == "outsource":
            outsource_total += cost
            vid = (detail or {}).get("vendor_id")
            if vid:
                vendor_costs[vid] = vendor_costs.get(vid, 0) + cost
        elif cat == "internal":
            internal_total += cost
        elif cat == "extra":
            extra_total += cost

    income = sum((p.budget or 0) for p in projects)
    top_projects = []
    for pid, c in sorted(project_costs.items(), key=lambda x: -x[1])[:10]:
        p = projects_map.get(pid)
        top_projects.append({
            "project_id": pid,
            "project_code": p.code if p else "",
            "project_name": p.name if p else "",
            "cost": round(c, 2),
            "budget": p.budget if p else 0,
        })

    outsource_by_vendor = []
    for vid, c in sorted(vendor_costs.items(), key=lambda x: -x[1]):
        v = vendors_map.get(vid)
        outsource_by_vendor.append({
            "vendor_id": vid,
            "vendor_name": v.name if v else "",
            "cost": round(c, 2),
        })

    return {
        "income": round(income, 2),
        "costs": {
            "production": round(production_total, 2),
            "outsource": round(outsource_total, 2),
            "internal": round(internal_total, 2),
            "extra": round(extra_total, 2),
            "total": round(production_total + outsource_total + internal_total + extra_total, 2),
        },
        "top_projects": top_projects,
        "outsource_by_vendor": outsource_by_vendor,
        "projects": [
            {
                "id": p.id,
                "code": p.code,
                "name": p.name,
                "budget": p.budget,
                "spent": p.spent,
            }
            for p in projects
        ],
    }
