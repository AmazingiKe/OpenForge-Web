# Forge AI Module - Agent Tools
# 职责: forge_agent 的全部工具实现（查询 / 成本估价 / 外包商统计 / 排期参数翻译）。
# 机制/策略:
#   - 查询类工具直接查库返回结构化数据，AI 负责组织回答（只读，无写操作）
#   - 排期工具只做「意图 → 参数」翻译，金额/日期计算留在前端唯一引擎(scheduleByBudget)
# 注册方式: import 本模块即触发 @forge_agent.tool 装饰器注册（由 forge_agent.py 末尾统一引入）。

import statistics
from datetime import datetime, timedelta
from typing import Any, Dict, List, Literal, Optional

from pydantic_ai import RunContext
from sqlmodel import Session, select

from forge_server.modules.ai.agent.forge_agent import AgentDeps, forge_agent
from forge_server.modules.flow.models import (
    ExtraDetail,
    OutsourceDetail,
    Project,
    ProjectTypeCategory,
    TimeSpan,
    WorkKindCategory,
    WorkTimeLink,
    WorkUnit,
)
from forge_server.modules.organization.models import OutsourceCategory, User, UserRate, Vendor

# work_units.status_id 完成态字典值（与前端 FlowProvider statusIdMap 对齐）
WORK_STATUS_DONE = "DONE"
# 档期查询缺省窗口 / 单人任务列表截断
WORKLOAD_DEFAULT_DAYS = 14
WORKLOAD_TASK_LIMIT = 20
# 进度风险：临期窗口天数 / 逾期与临期列表截断
SCHEDULE_UPCOMING_WINDOW_DAYS = 7
SCHEDULE_RISK_LIST_LIMIT = 15


# ---------- 查询类工具（只读，直接查库，数据原样给模型组织回答） ----------


def _require_session(ctx: RunContext[AgentDeps]) -> Session:
    """DB 会话护栏：未注入直接抛错（快失败）。"""
    session = ctx.deps.session
    if session is None:
        raise RuntimeError("AgentDeps.session 未注入，无法执行查询工具")
    return session


@forge_agent.tool
def list_projects(ctx: RunContext[AgentDeps]) -> List[Dict[str, Any]]:
    """查询全部活跃项目的基本盘（名称/编码/预算/已花费/起止日期）。

    用户问「有哪些项目」「各项目预算/花了多少」「项目周期」等宏观问题时调用。
    """
    session = _require_session(ctx)
    rows = session.exec(select(Project).where(Project.is_active == True)).all()  # noqa: E712
    return [
        {
            "name": row.name,
            "code": row.code,
            "budget": row.budget,
            "spent": row.spent,
            "start": row.start_date,
            "delivery": row.delivery_date,
        }
        for row in rows
    ]


def _find_project(session: Session, project_name: str) -> Optional[Project]:
    """按名称/编码模糊匹配活跃项目（查询工具共用）。"""
    pattern = f"%{project_name}%"
    return session.exec(
        select(Project).where(
            Project.is_active == True,  # noqa: E712
            (Project.name.ilike(pattern)) | (Project.code.ilike(pattern)),
        )
    ).first()


@forge_agent.tool
def query_work_units(
    ctx: RunContext[AgentDeps],
    project_name: str,
    keyword: str = "",
    limit: int = 50,
) -> Dict[str, Any]:
    """查询指定项目下的任务/镜头清单（镜号、名称、类型、排期起止）。

    用户问「XX 项目有哪些镜头/任务」「某镜号的排期」「任务进展」时调用。
    keyword 可按镜号或任务名过滤；结果超过 limit 只返回前 limit 条并给出总数。
    """
    session = _require_session(ctx)
    project = _find_project(session, project_name)
    if project is None:
        return {"error": f"未找到名称或编码匹配「{project_name}」的活跃项目"}

    stmt = select(WorkUnit).where(
        WorkUnit.project_id == project.id,
        WorkUnit.is_active == True,  # noqa: E712
    )
    if keyword.strip():
        kw = f"%{keyword.strip()}%"
        stmt = stmt.where((WorkUnit.code.ilike(kw)) | (WorkUnit.name.ilike(kw)))
    units = session.exec(stmt.order_by(WorkUnit.code)).all()
    total = len(units)
    shown = units[:limit]

    # 任务类型名映射（一次取全，避免逐条 join）
    kind_rows = session.exec(select(WorkKindCategory)).all()
    kind_names = {k.id: k.name for k in kind_rows}

    # 排期日期：批量查 link → span，python 聚合每任务 min(start)~max(end)，避免 N+1
    unit_ids = [u.id for u in shown]
    span_range: Dict[str, List[Any]] = {}
    if unit_ids:
        links = session.exec(
            select(WorkTimeLink).where(
                WorkTimeLink.work_unit_id.in_(unit_ids),
                WorkTimeLink.is_active == True,  # noqa: E712
            )
        ).all()
        span_ids = [link.time_span_id for link in links]
        spans = {}
        if span_ids:
            span_rows = session.exec(
                select(TimeSpan).where(
                    TimeSpan.id.in_(span_ids),
                    TimeSpan.is_active == True,  # noqa: E712
                )
            ).all()
            spans = {s.id: s for s in span_rows}
        for link in links:
            span = spans.get(link.time_span_id)
            if span is None:
                continue
            current = span_range.get(link.work_unit_id)
            if current is None:
                span_range[link.work_unit_id] = [span.start_at, span.end_at]
            else:
                if span.start_at < current[0]:
                    current[0] = span.start_at
                if span.end_at > current[1]:
                    current[1] = span.end_at

    items = []
    for unit in shown:
        date_range = span_range.get(unit.id)
        start = None
        end = None
        if date_range is not None:
            start = date_range[0].strftime("%Y-%m-%d")
            end = date_range[1].strftime("%Y-%m-%d")
        items.append(
            {
                "code": unit.code,
                "name": unit.name,
                "kind": kind_names.get(unit.work_kind_id, unit.work_kind_id),
                "start": start,
                "end": end,
            }
        )

    return {"project": project.name, "total": total, "shown": len(items), "items": items}


@forge_agent.tool
def get_project_expense(ctx: RunContext[AgentDeps], project_name: str) -> Dict[str, Any]:
    """查询指定项目的支出构成：外包支出合计、额外开支合计、任务量。

    用户问「XX 项目钱花哪了」「外包花了多少」「支出构成/资金流向」时调用。
    project_name 支持项目名称或编码的模糊匹配。
    """
    session = _require_session(ctx)
    project = _find_project(session, project_name)
    if project is None:
        return {"error": f"未找到名称或编码匹配「{project_name}」的活跃项目"}

    unit_rows = session.exec(
        select(WorkUnit.id).where(
            WorkUnit.project_id == project.id,
            WorkUnit.is_active == True,  # noqa: E712
        )
    ).all()
    unit_ids = list(unit_rows)

    outsource_total = 0.0
    extra_total = 0.0
    if unit_ids:
        outsource_rows = session.exec(
            select(OutsourceDetail).where(
                OutsourceDetail.work_unit_id.in_(unit_ids),
                OutsourceDetail.is_active == True,  # noqa: E712
            )
        ).all()
        for detail in outsource_rows:
            outsource_total += detail.quantity * detail.unit_price

        extra_rows = session.exec(
            select(ExtraDetail).where(
                ExtraDetail.work_unit_id.in_(unit_ids),
                ExtraDetail.is_active == True,  # noqa: E712
            )
        ).all()
        for detail in extra_rows:
            extra_total += detail.quantity * detail.unit_price

    return {
        "project": project.name,
        "code": project.code,
        "budget": project.budget,
        "spent_recorded": project.spent,  # 项目表记录的已花费
        "outsource_total": outsource_total,  # 外包支出（发包量×单价合计）
        "extra_total": extra_total,  # 额外开支（数量×单价合计）
        "work_unit_count": len(unit_ids),
        "note": "制作人力成本(人天×费率)由前端财务中心核算，此处不含",
    }


def _rate_for_date(rates: List[UserRate], user_id: Optional[str], date_str: str) -> float:
    """取用户在指定日期生效的费率（镜像前端 getRateForDate 口径：effective_from 降序取首个命中区间）。"""
    if not user_id:
        return 0.0
    candidates = [r for r in rates if r.user_id == user_id]
    candidates.sort(key=lambda r: r.effective_from, reverse=True)
    day = date_str[:10]
    for rate_row in candidates:
        if day < rate_row.effective_from[:10]:
            continue
        if rate_row.effective_to and day > rate_row.effective_to[:10]:
            continue
        return rate_row.rate
    return 0.0


def _compute_unit_costs(session: Session, units: List[WorkUnit]) -> Dict[str, Dict[str, Any]]:
    """批量核算 WorkUnit 成本（成本类工具共用的唯一口径）。

    人力类 = 逐段排期天数 × 执行人该段开始日费率（估算，精确核算以财务中心为准）；
    外包/额外类 = 数量 × 单价。返回 {unit_id: {"cost", "source"}}，成本为 0 的不收录。
    """
    if not units:
        return {}
    unit_ids = [u.id for u in units]
    rates = session.exec(
        select(UserRate).where(UserRate.is_active == True)  # noqa: E712
    ).all()

    # 批量取外包/额外明细（明细金额直接计入）
    outsource_map: Dict[str, float] = {}
    for d in session.exec(
        select(OutsourceDetail).where(
            OutsourceDetail.work_unit_id.in_(unit_ids),
            OutsourceDetail.is_active == True,  # noqa: E712
        )
    ).all():
        outsource_map[d.work_unit_id] = outsource_map.get(d.work_unit_id, 0.0) + d.quantity * d.unit_price
    extra_map: Dict[str, float] = {}
    for d in session.exec(
        select(ExtraDetail).where(
            ExtraDetail.work_unit_id.in_(unit_ids),
            ExtraDetail.is_active == True,  # noqa: E712
        )
    ).all():
        extra_map[d.work_unit_id] = extra_map.get(d.work_unit_id, 0.0) + d.quantity * d.unit_price

    # 批量取排期段（人力类逐段计费）
    links = session.exec(
        select(WorkTimeLink).where(
            WorkTimeLink.work_unit_id.in_(unit_ids),
            WorkTimeLink.is_active == True,  # noqa: E712
        )
    ).all()
    span_ids = [link.time_span_id for link in links]
    spans: Dict[str, TimeSpan] = {}
    if span_ids:
        for s in session.exec(
            select(TimeSpan).where(
                TimeSpan.id.in_(span_ids),
                TimeSpan.is_active == True,  # noqa: E712
            )
        ).all():
            spans[s.id] = s

    unit_by_id = {u.id: u for u in units}
    labor_map: Dict[str, float] = {}
    for link in links:
        span = spans.get(link.time_span_id)
        unit = unit_by_id.get(link.work_unit_id)
        if span is None or unit is None:
            continue
        # 已有明细金额的（外包/额外）不再按人力计费
        if link.work_unit_id in outsource_map or link.work_unit_id in extra_map:
            continue
        # 天数：半天粒度估算（前端槽位制的近似口径）
        seconds = (span.end_at - span.start_at).total_seconds()
        days = max(0.5, round(seconds / 86400 * 2) / 2)
        rate = _rate_for_date(rates, unit.assignee_id, span.start_at.strftime("%Y-%m-%d"))
        labor_map[link.work_unit_id] = labor_map.get(link.work_unit_id, 0.0) + days * rate

    result: Dict[str, Dict[str, Any]] = {}
    for unit in units:
        cost = outsource_map.get(unit.id, 0.0) + extra_map.get(unit.id, 0.0) + labor_map.get(unit.id, 0.0)
        if cost <= 0:
            continue
        source = "labor"
        if unit.id in outsource_map:
            source = "outsource"
        elif unit.id in extra_map:
            source = "extra"
        result[unit.id] = {"cost": cost, "source": source}
    return result


@forge_agent.tool
def get_shot_costs(ctx: RunContext[AgentDeps], project_name: str, top_n: int = 10) -> Dict[str, Any]:
    """核算指定项目各镜头/任务的成本并按金额降序排列。

    用户问「哪个镜头最贵」「各镜头成本排行」「制作成本分布」时调用。
    口径：人力类 = 逐段排期天数 × 执行人该段开始日费率（估算，精确核算以财务中心为准）；
    外包/额外类 = 数量 × 单价。返回前 top_n 条与全项目合计。
    """
    session = _require_session(ctx)
    project = _find_project(session, project_name)
    if project is None:
        return {"error": f"未找到名称或编码匹配「{project_name}」的活跃项目"}

    units = session.exec(
        select(WorkUnit).where(
            WorkUnit.project_id == project.id,
            WorkUnit.is_active == True,  # noqa: E712
        )
    ).all()
    if not units:
        return {"project": project.name, "total_cost": 0, "items": []}

    kind_rows = session.exec(select(WorkKindCategory)).all()
    kind_names = {k.id: k.name for k in kind_rows}
    unit_costs = _compute_unit_costs(session, units)

    items = []
    for unit in units:
        entry = unit_costs.get(unit.id)
        if entry is None:
            continue
        items.append(
            {
                "code": unit.code,
                "name": unit.name,
                "kind": kind_names.get(unit.work_kind_id, unit.work_kind_id),
                "cost": round(entry["cost"], 2),
                "source": entry["source"],
            }
        )
    items.sort(key=lambda x: x["cost"], reverse=True)

    total_cost = round(sum(item["cost"] for item in items), 2)
    return {
        "project": project.name,
        "total_cost": total_cost,
        "counted": len(items),
        "items": items[:top_n],
        "note": "人力成本为估算口径(排期天数×费率)，精确核算以财务中心为准",
    }


def _collect_shot_samples(session: Session, projects: List[Project]) -> List[Dict[str, Any]]:
    """把各项目带镜号的 WorkUnit 聚合成镜头样本（同一镜号多环节成本求和）。

    镜头 = project + code 维度；无镜号或成本为 0 的任务不进样本。
    """
    kind_rows = session.exec(select(WorkKindCategory)).all()
    kind_names = {k.id: k.name for k in kind_rows}

    samples: List[Dict[str, Any]] = []
    for project in projects:
        units = session.exec(
            select(WorkUnit).where(
                WorkUnit.project_id == project.id,
                WorkUnit.is_active == True,  # noqa: E712
            )
        ).all()
        coded_units = [u for u in units if u.code and u.code.strip()]
        if not coded_units:
            continue
        unit_costs = _compute_unit_costs(session, coded_units)

        shots: Dict[str, Dict[str, Any]] = {}
        for unit in coded_units:
            entry = unit_costs.get(unit.id)
            if entry is None:
                continue
            shot = shots.get(unit.code)
            if shot is None:
                shot = {
                    "project": project.name,
                    "project_type_id": project.project_type_id,
                    "code": unit.code,
                    "names": [],
                    "total": 0.0,
                    "kinds": {},
                }
                shots[unit.code] = shot
            if unit.name not in shot["names"]:
                shot["names"].append(unit.name)
            kind = kind_names.get(unit.work_kind_id, unit.work_kind_id)
            shot["total"] += entry["cost"]
            shot["kinds"][kind] = shot["kinds"].get(kind, 0.0) + entry["cost"]
        samples.extend(shots.values())
    return samples


@forge_agent.tool
def get_shot_cost_stats(
    ctx: RunContext[AgentDeps],
    project_type: Optional[str] = None,
    recent_months: Optional[int] = None,
) -> Dict[str, Any]:
    """统计历史项目（含归档）的单镜头成本分布，用于推测「一个镜头大概多少钱」。

    用户问「一个镜头大概多少钱」「镜头成本行情」「报价参考」时调用。
    回答时报中位数 + P25~P75 区间，不报单一精确值；不同项目类型差异大，
    用户未说明类型时结合 by_project_type 主动区分说明。

    Args:
        project_type: 项目类型名称/编码模糊过滤（如 TVC、番剧）。
        recent_months: 只统计最近 N 个月内开始的项目（费率随时间上涨，久远样本失真）。
    """
    session = _require_session(ctx)
    projects = list(session.exec(select(Project)).all())  # 含归档项目，历史样本越全越好

    type_rows = session.exec(select(ProjectTypeCategory)).all()
    type_names = {t.id: t.name for t in type_rows}
    if project_type:
        kw = project_type.strip().lower()
        matched_type_ids = set()
        for t in type_rows:
            haystack = f"{t.name} {t.code}".lower()
            if kw in haystack:
                matched_type_ids.add(t.id)
        if not matched_type_ids:
            return {"error": f"未找到匹配「{project_type}」的项目类型"}
        projects = [p for p in projects if p.project_type_id in matched_type_ids]
    if recent_months:
        cutoff = (datetime.now() - timedelta(days=recent_months * 30)).strftime("%Y-%m-%d")
        projects = [p for p in projects if p.start_date and p.start_date[:10] >= cutoff]
    if not projects:
        return {"error": "没有匹配过滤条件的历史项目"}

    samples = _collect_shot_samples(session, projects)
    if not samples:
        return {"error": "匹配的项目中没有可核算成本的镜头样本"}
    totals = sorted(s["total"] for s in samples)

    # 分位数：样本 < 4 时退化为 min/max
    if len(totals) >= 4:
        quartiles = statistics.quantiles(totals, n=4)
        p25 = quartiles[0]
        p75 = quartiles[2]
    else:
        p25 = totals[0]
        p75 = totals[-1]

    # 各环节在含该环节镜头中的平均成本
    kind_totals: Dict[str, float] = {}
    kind_counts: Dict[str, int] = {}
    for s in samples:
        for kind, cost in s["kinds"].items():
            kind_totals[kind] = kind_totals.get(kind, 0.0) + cost
            kind_counts[kind] = kind_counts.get(kind, 0) + 1
    kind_breakdown_avg = {}
    for kind in kind_totals:
        kind_breakdown_avg[kind] = round(kind_totals[kind] / kind_counts[kind], 2)

    # 按项目类型分组的中位数
    type_groups: Dict[str, List[float]] = {}
    for s in samples:
        type_name = type_names.get(s["project_type_id"])
        if type_name is None:
            type_name = "未分类"
        type_groups.setdefault(type_name, []).append(s["total"])
    by_project_type = {}
    for type_name, values in type_groups.items():
        by_project_type[type_name] = {
            "shots": len(values),
            "median": round(statistics.median(values), 2),
        }

    return {
        "sample_projects": len({s["project"] for s in samples}),
        "sample_shots": len(totals),
        "median": round(statistics.median(totals), 2),
        "mean": round(statistics.mean(totals), 2),
        "p25": round(p25, 2),
        "p75": round(p75, 2),
        "min": round(totals[0], 2),
        "max": round(totals[-1], 2),
        "kind_breakdown_avg": kind_breakdown_avg,
        "by_project_type": by_project_type,
        "note": "镜头=同镜号全部环节成本之和；人力为估算口径(排期天数×费率)，0 成本样本已剔除",
    }


@forge_agent.tool
def find_similar_shots(ctx: RunContext[AgentDeps], keyword: str, top_n: int = 10) -> Dict[str, Any]:
    """按关键词在全部历史项目（含归档）中找相似镜头及其实际成本构成。

    用户问某类镜头的价格（如「爆炸镜头多少钱」「水墨风格的成本」）时优先调用；
    有同类样本就基于样本报区间，没有再退回 get_shot_cost_stats 用全局分布回答。
    """
    session = _require_session(ctx)
    kw = keyword.strip().lower()
    if not kw:
        return {"error": "keyword 不能为空"}

    projects = list(session.exec(select(Project)).all())
    samples = _collect_shot_samples(session, projects)

    matched = []
    for s in samples:
        haystack = f"{s['code']} {' '.join(s['names'])}".lower()
        if kw in haystack:
            matched.append(s)
    if not matched:
        return {"matched": 0, "items": [], "note": f"没有找到匹配「{keyword}」的历史镜头，可改用 get_shot_cost_stats 全局分布"}

    matched.sort(key=lambda s: s["total"], reverse=True)
    items = []
    for s in matched[:top_n]:
        kinds = {}
        for kind, cost in s["kinds"].items():
            kinds[kind] = round(cost, 2)
        items.append(
            {
                "project": s["project"],
                "code": s["code"],
                "name": " / ".join(s["names"][:3]),
                "total": round(s["total"], 2),
                "kinds": kinds,
            }
        )

    matched_totals = [s["total"] for s in matched]
    return {
        "matched": len(matched),
        "median": round(statistics.median(matched_totals), 2),
        "items": items,
        "note": "人力为估算口径(排期天数×费率)；匹配基于镜号/任务名称关键词，样本少时慎下结论",
    }


@forge_agent.tool
def get_vendor_stats(
    ctx: RunContext[AgentDeps],
    category: Optional[str] = None,
    top_n: int = 10,
) -> Dict[str, Any]:
    """统计各外包公司的历史合作情况（单数/项目数/总金额/单价区间/擅长领域）。

    用户问「XX环节找哪家外包」「推荐外包商」「哪家公司合作最多/单价多少」时调用。
    推荐时结合合作次数、单价区间与擅长领域说明理由，不要只报最便宜的。

    Args:
        category: 外包业务环节名称/编码模糊过滤（如 合成、动画、ANIMATION）。
    """
    session = _require_session(ctx)
    details = list(
        session.exec(
            select(OutsourceDetail).where(OutsourceDetail.is_active == True)  # noqa: E712
        ).all()
    )
    cat_rows = session.exec(select(OutsourceCategory)).all()
    cat_names = {c.id: c.name for c in cat_rows}

    if category:
        kw = category.strip().lower()
        matched_cat_ids = set()
        for c in cat_rows:
            haystack = f"{c.name} {c.code} {c.short_name or ''} {c.name_en or ''}".lower()
            if kw in haystack:
                matched_cat_ids.add(c.id)
        if not matched_cat_ids:
            return {"error": f"未找到匹配「{category}」的外包业务分类"}
        filtered = []
        for d in details:
            category_ids = d.outsource_category_id or []
            for cid in category_ids:
                if cid in matched_cat_ids:
                    filtered.append(d)
                    break
        details = filtered

    details = [d for d in details if d.vendor_id]
    if not details:
        return {"error": "没有匹配的外包合作记录"}

    vendors = {v.id: v for v in session.exec(select(Vendor)).all()}
    # 经 work_unit 关联出项目维度（统计各外包商合作过的项目）
    unit_ids = list({d.work_unit_id for d in details})
    unit_project: Dict[str, Optional[str]] = {}
    for u in session.exec(select(WorkUnit).where(WorkUnit.id.in_(unit_ids))).all():
        unit_project[u.id] = u.project_id
    all_project_ids = list({pid for pid in unit_project.values() if pid})
    project_names: Dict[str, str] = {}
    if all_project_ids:
        for p in session.exec(select(Project).where(Project.id.in_(all_project_ids))).all():
            project_names[p.id] = p.name

    per_vendor: Dict[str, Dict[str, Any]] = {}
    for d in details:
        agg = per_vendor.get(d.vendor_id)
        if agg is None:
            agg = {
                "orders": 0,
                "total_amount": 0.0,
                "unit_prices": [],
                "project_ids": set(),
                "category_ids": set(),
                "currencies": set(),
            }
            per_vendor[d.vendor_id] = agg
        agg["orders"] += 1
        agg["total_amount"] += d.quantity * d.unit_price
        agg["unit_prices"].append(d.unit_price)
        project_id = unit_project.get(d.work_unit_id)
        if project_id:
            agg["project_ids"].add(project_id)
        for cid in d.outsource_category_id or []:
            agg["category_ids"].add(cid)
        agg["currencies"].add(d.currency)

    ranked = sorted(per_vendor.items(), key=lambda kv: kv[1]["total_amount"], reverse=True)
    items = []
    for vendor_id, agg in ranked[:top_n]:
        vendor = vendors.get(vendor_id)
        if vendor is None:
            vendor_name = vendor_id
            specialty = []
            vendor_note = None
        else:
            vendor_name = vendor.name
            specialty = [cat_names.get(cid, cid) for cid in vendor.categories or []]
            vendor_note = vendor.note
        worked_categories = [cat_names.get(cid, cid) for cid in agg["category_ids"]]
        worked_projects = sorted(project_names.get(pid, pid) for pid in agg["project_ids"])
        items.append(
            {
                "vendor": vendor_name,
                "orders": agg["orders"],
                "project_count": len(agg["project_ids"]),
                "projects": worked_projects[:8],  # 护栏截断，全量走 get_vendor_profile
                "total_amount": round(agg["total_amount"], 2),
                "avg_unit_price": round(statistics.mean(agg["unit_prices"]), 2),
                "unit_price_range": [round(min(agg["unit_prices"]), 2), round(max(agg["unit_prices"]), 2)],
                "worked_categories": worked_categories,
                "specialty": specialty,
                "currencies": sorted(agg["currencies"]),
                "vendor_note": vendor_note,
            }
        )

    return {
        "counted_vendors": len(per_vendor),
        "items": items,
        "note": "金额=数量×单价合计；currencies 含非 CNY 时金额未做汇率折算，需提示用户",
    }


@forge_agent.tool
def get_vendor_profile(ctx: RunContext[AgentDeps], vendor_name: str) -> Dict[str, Any]:
    """查询单个外包公司的完整档案：擅长领域、参与项目名单、合作次数、总金额、分环节均价。

    用户问「XX 公司做过哪些项目」「XX 公司平均价钱/优势是什么」「和 XX 合作过几次」时调用。
    vendor_name 支持公司名/简称模糊匹配；多公司横向对比用 get_vendor_stats。
    """
    session = _require_session(ctx)
    kw = f"%{vendor_name.strip()}%"
    vendor = session.exec(
        select(Vendor).where((Vendor.name.ilike(kw)) | (Vendor.nickname.ilike(kw)))
    ).first()
    if vendor is None:
        return {"error": f"未找到名称匹配「{vendor_name}」的外包公司"}

    cat_names = {c.id: c.name for c in session.exec(select(OutsourceCategory)).all()}
    specialty = [cat_names.get(cid, cid) for cid in vendor.categories or []]

    details = list(
        session.exec(
            select(OutsourceDetail).where(
                OutsourceDetail.vendor_id == vendor.id,
                OutsourceDetail.is_active == True,  # noqa: E712
            )
        ).all()
    )
    if not details:
        return {
            "vendor": vendor.name,
            "nickname": vendor.nickname,
            "specialty": specialty,
            "vendor_note": vendor.note,
            "orders": 0,
            "note": "该公司暂无外包合作记录",
        }

    # 经 work_unit 关联出参与项目名单
    unit_ids = list({d.work_unit_id for d in details})
    unit_project: Dict[str, Optional[str]] = {}
    for u in session.exec(select(WorkUnit).where(WorkUnit.id.in_(unit_ids))).all():
        unit_project[u.id] = u.project_id
    project_ids = list({pid for pid in unit_project.values() if pid})
    projects = []
    if project_ids:
        for p in session.exec(select(Project).where(Project.id.in_(project_ids))).all():
            projects.append(p.name)

    total_amount = 0.0
    unit_prices: List[float] = []
    currencies = set()
    per_category: Dict[str, Dict[str, Any]] = {}
    for d in details:
        amount = d.quantity * d.unit_price
        total_amount += amount
        unit_prices.append(d.unit_price)
        currencies.add(d.currency)
        for cid in d.outsource_category_id or []:
            agg = per_category.get(cid)
            if agg is None:
                agg = {"orders": 0, "total_amount": 0.0, "unit_prices": []}
                per_category[cid] = agg
            agg["orders"] += 1
            agg["total_amount"] += amount
            agg["unit_prices"].append(d.unit_price)

    by_category = []
    for cid, agg in per_category.items():
        by_category.append(
            {
                "category": cat_names.get(cid, cid),
                "orders": agg["orders"],
                "total_amount": round(agg["total_amount"], 2),
                "avg_unit_price": round(statistics.mean(agg["unit_prices"]), 2),
                "unit_price_range": [round(min(agg["unit_prices"]), 2), round(max(agg["unit_prices"]), 2)],
            }
        )
    by_category.sort(key=lambda x: x["total_amount"], reverse=True)

    return {
        "vendor": vendor.name,
        "nickname": vendor.nickname,
        "specialty": specialty,
        "vendor_note": vendor.note,
        "orders": len(details),
        "project_count": len(projects),
        "projects": sorted(projects),
        "total_amount": round(total_amount, 2),
        "avg_unit_price": round(statistics.mean(unit_prices), 2),
        "unit_price_range": [round(min(unit_prices), 2), round(max(unit_prices), 2)],
        "by_category": by_category,
        "currencies": sorted(currencies),
        "note": "金额=数量×单价合计；currencies 含非 CNY 时金额未做汇率折算，需提示用户",
    }


# ---------- 运营健康工具（档期 / 预算 / 进度） ----------


@forge_agent.tool
def get_user_workload(
    ctx: RunContext[AgentDeps],
    user_name: str,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
) -> Dict[str, Any]:
    """查询成员在时间段内的排期饱和度与空档。

    用户问「XX 下周有没有空」「XX 这个月排了多少活」「谁有空接活」时调用；
    问多人时逐人调用。口径：占用=该成员执行任务的排期段覆盖的自然日，
    同一天多任务并行只计一次，未扣周末/节假日。

    Args:
        user_name: 成员姓名/昵称模糊匹配。
        start_date: YYYY-MM-DD，缺省今天。
        end_date: YYYY-MM-DD，缺省 start_date 起 14 天。
    """
    session = _require_session(ctx)
    kw = f"%{user_name.strip()}%"
    users = session.exec(
        select(User).where(
            User.is_active == True,  # noqa: E712
            (User.name.ilike(kw)) | (User.nickname.ilike(kw)),
        )
    ).all()
    if not users:
        return {"error": f"未找到名称匹配「{user_name}」的成员"}
    if len(users) > 3:
        return {
            "error": f"「{user_name}」匹配到 {len(users)} 名成员，请用更精确的姓名",
            "candidates": [u.name for u in users[:10]],
        }

    if start_date:
        range_start = datetime.strptime(start_date[:10], "%Y-%m-%d").date()
    else:
        range_start = datetime.now().date()
    if end_date:
        range_end = datetime.strptime(end_date[:10], "%Y-%m-%d").date()
    else:
        range_end = range_start + timedelta(days=WORKLOAD_DEFAULT_DAYS - 1)
    if range_end < range_start:
        return {"error": "end_date 不能早于 start_date"}

    project_names = {p.id: p.name for p in session.exec(select(Project)).all()}
    items = []
    for user in users:
        units = session.exec(
            select(WorkUnit).where(
                WorkUnit.assignee_id == user.id,
                WorkUnit.is_active == True,  # noqa: E712
            )
        ).all()
        unit_by_id = {u.id: u for u in units}
        occupied_days: set = set()
        tasks = []
        if unit_by_id:
            links = session.exec(
                select(WorkTimeLink).where(
                    WorkTimeLink.work_unit_id.in_(list(unit_by_id)),
                    WorkTimeLink.is_active == True,  # noqa: E712
                )
            ).all()
            span_ids = [link.time_span_id for link in links]
            spans: Dict[str, TimeSpan] = {}
            if span_ids:
                for s in session.exec(
                    select(TimeSpan).where(
                        TimeSpan.id.in_(span_ids),
                        TimeSpan.is_active == True,  # noqa: E712
                    )
                ).all():
                    spans[s.id] = s
            for link in links:
                span = spans.get(link.time_span_id)
                unit = unit_by_id.get(link.work_unit_id)
                if span is None or unit is None:
                    continue
                span_start = span.start_at.date()
                span_end = span.end_at.date()
                clip_start = max(span_start, range_start)
                clip_end = min(span_end, range_end)
                if clip_start > clip_end:
                    continue
                day = clip_start
                while day <= clip_end:
                    occupied_days.add(day)
                    day += timedelta(days=1)
                tasks.append(
                    {
                        "code": unit.code,
                        "name": unit.name,
                        "project": project_names.get(unit.project_id, ""),
                        "start": span_start.isoformat(),
                        "end": span_end.isoformat(),
                        "done": unit.status_id == WORK_STATUS_DONE,
                    }
                )
        total_days = (range_end - range_start).days + 1
        tasks.sort(key=lambda t: t["start"])
        items.append(
            {
                "user": user.name,
                "range": [range_start.isoformat(), range_end.isoformat()],
                "occupied_days": len(occupied_days),
                "free_days": total_days - len(occupied_days),
                "tasks_in_range": len(tasks),
                "tasks": tasks[:WORKLOAD_TASK_LIMIT],
            }
        )
    return {"items": items, "note": "占用按自然日计（未扣周末/节假日）；空档=区间内无任何排期覆盖的天数"}


@forge_agent.tool
def get_budget_health(ctx: RunContext[AgentDeps], project_name: Optional[str] = None) -> Dict[str, Any]:
    """预算燃烧健康度：预算 vs 已花费 + 按时间进度线性外推完工花费，评估超支风险。

    用户问「钱够不够」「预算还剩多少」「哪些项目有超支风险」时调用。
    project_name 缺省 = 体检全部活跃项目。回答时先报 projected_over_budget 的项目。
    """
    session = _require_session(ctx)
    if project_name:
        project = _find_project(session, project_name)
        if project is None:
            return {"error": f"未找到名称或编码匹配「{project_name}」的活跃项目"}
        projects = [project]
    else:
        projects = list(
            session.exec(select(Project).where(Project.is_active == True)).all()  # noqa: E712
        )
    if not projects:
        return {"error": "没有活跃项目"}

    today = datetime.now().date()
    items = []
    for p in projects:
        spent = p.spent or 0.0
        entry: Dict[str, Any] = {
            "project": p.name,
            "budget": p.budget,
            "spent": spent,
            "start": p.start_date,
            "delivery": p.delivery_date,
        }
        if p.budget > 0:
            entry["budget_usage"] = round(spent / p.budget, 3)
        if p.start_date and p.delivery_date:
            start = datetime.strptime(p.start_date[:10], "%Y-%m-%d").date()
            end = datetime.strptime(p.delivery_date[:10], "%Y-%m-%d").date()
            total_days = (end - start).days
            if total_days > 0:
                elapsed = (today - start).days
                progress = min(max(elapsed / total_days, 0.0), 1.0)
                entry["time_progress"] = round(progress, 3)
                if progress > 0 and p.budget > 0:
                    projected = spent / progress
                    entry["projected_total_spend"] = round(projected, 2)
                    entry["projected_over_budget"] = projected > p.budget
        items.append(entry)
    items.sort(key=lambda x: x.get("budget_usage", 0), reverse=True)
    return {
        "items": items,
        "note": "外推=已花费÷时间进度的线性估算，未考虑花费前置/后置节奏；spent 为项目表记录值",
    }


@forge_agent.tool
def get_schedule_risk(ctx: RunContext[AgentDeps], project_name: str) -> Dict[str, Any]:
    """项目进度风险体检：逾期任务、临期任务、未排期任务与交付日倒计时。

    用户问「项目来得及吗」「哪些任务拖了/逾期」「进度怎么样」时调用。
    口径：逾期=排期截止已过且状态非完成；临期=7 天内到期且未完成。
    """
    session = _require_session(ctx)
    project = _find_project(session, project_name)
    if project is None:
        return {"error": f"未找到名称或编码匹配「{project_name}」的活跃项目"}

    units = session.exec(
        select(WorkUnit).where(
            WorkUnit.project_id == project.id,
            WorkUnit.is_active == True,  # noqa: E712
        )
    ).all()
    if not units:
        return {"project": project.name, "total_units": 0, "note": "项目下没有任务"}

    kind_rows = session.exec(select(WorkKindCategory)).all()
    kind_names = {k.id: k.name for k in kind_rows}
    user_names = {u.id: u.name for u in session.exec(select(User)).all()}

    # 批量取每个任务的排期区间（min start ~ max end）
    unit_ids = [u.id for u in units]
    links = session.exec(
        select(WorkTimeLink).where(
            WorkTimeLink.work_unit_id.in_(unit_ids),
            WorkTimeLink.is_active == True,  # noqa: E712
        )
    ).all()
    span_ids = [link.time_span_id for link in links]
    spans: Dict[str, TimeSpan] = {}
    if span_ids:
        for s in session.exec(
            select(TimeSpan).where(
                TimeSpan.id.in_(span_ids),
                TimeSpan.is_active == True,  # noqa: E712
            )
        ).all():
            spans[s.id] = s
    unit_range: Dict[str, List[Any]] = {}
    for link in links:
        span = spans.get(link.time_span_id)
        if span is None:
            continue
        current = unit_range.get(link.work_unit_id)
        if current is None:
            unit_range[link.work_unit_id] = [span.start_at.date(), span.end_at.date()]
        else:
            if span.start_at.date() < current[0]:
                current[0] = span.start_at.date()
            if span.end_at.date() > current[1]:
                current[1] = span.end_at.date()

    today = datetime.now().date()
    upcoming_deadline = today + timedelta(days=SCHEDULE_UPCOMING_WINDOW_DAYS)
    done_count = 0
    unscheduled_count = 0
    overdue = []
    upcoming = []
    for unit in units:
        if unit.status_id == WORK_STATUS_DONE:
            done_count += 1
            continue
        date_range = unit_range.get(unit.id)
        if date_range is None:
            unscheduled_count += 1
            continue
        end = date_range[1]
        item = {
            "code": unit.code,
            "name": unit.name,
            "kind": kind_names.get(unit.work_kind_id, unit.work_kind_id),
            "assignee": user_names.get(unit.assignee_id, ""),
            "end": end.isoformat(),
        }
        if end < today:
            item["days_overdue"] = (today - end).days
            overdue.append(item)
        elif end <= upcoming_deadline:
            upcoming.append(item)
    overdue.sort(key=lambda x: x["days_overdue"], reverse=True)
    upcoming.sort(key=lambda x: x["end"])

    days_to_delivery = None
    if project.delivery_date:
        delivery = datetime.strptime(project.delivery_date[:10], "%Y-%m-%d").date()
        days_to_delivery = (delivery - today).days

    return {
        "project": project.name,
        "delivery_date": project.delivery_date,
        "days_to_delivery": days_to_delivery,
        "total_units": len(units),
        "done_units": done_count,
        "overdue_count": len(overdue),
        "overdue": overdue[:SCHEDULE_RISK_LIST_LIMIT],
        "upcoming_count": len(upcoming),
        "upcoming": upcoming[:SCHEDULE_RISK_LIST_LIMIT],
        "unscheduled_count": unscheduled_count,
        "note": "逾期=排期截止已过且未完成；临期=7 天内到期未完成；未排期=无任何排期段的未完成任务",
    }


@forge_agent.tool
def get_work_unit_price(
    ctx: RunContext[AgentDeps],
    project_name: str,
    unit_code_or_name: str,
) -> Dict[str, Any]:
    """查询单个任务/镜头的价格明细（外包发包量×单价、额外开支数量×单价）。

    用户问「某镜号/某任务多少钱」「这条外包单价是多少」时调用。
    注意：制作类任务的人力成本(人天×费率)由前端财务中心核算，本工具查不到，如实告知用户。
    """
    session = _require_session(ctx)
    project = _find_project(session, project_name)
    if project is None:
        return {"error": f"未找到名称或编码匹配「{project_name}」的活跃项目"}

    kw = f"%{unit_code_or_name.strip()}%"
    units = session.exec(
        select(WorkUnit).where(
            WorkUnit.project_id == project.id,
            WorkUnit.is_active == True,  # noqa: E712
            (WorkUnit.code.ilike(kw)) | (WorkUnit.name.ilike(kw)),
        )
    ).all()
    if not units:
        return {"error": f"项目「{project.name}」下未找到匹配「{unit_code_or_name}」的任务"}

    kind_rows = session.exec(select(WorkKindCategory)).all()
    kind_names = {k.id: k.name for k in kind_rows}

    items = []
    for unit in units[:10]:  # 模糊匹配可能多条，护栏截断
        entry: Dict[str, Any] = {
            "code": unit.code,
            "name": unit.name,
            "kind": kind_names.get(unit.work_kind_id, unit.work_kind_id),
        }
        outsource = session.exec(
            select(OutsourceDetail).where(
                OutsourceDetail.work_unit_id == unit.id,
                OutsourceDetail.is_active == True,  # noqa: E712
            )
        ).all()
        if outsource:
            entry["outsource"] = [
                {"quantity": d.quantity, "unit_price": d.unit_price, "total": d.quantity * d.unit_price}
                for d in outsource
            ]
        extra = session.exec(
            select(ExtraDetail).where(
                ExtraDetail.work_unit_id == unit.id,
                ExtraDetail.is_active == True,  # noqa: E712
            )
        ).all()
        if extra:
            entry["extra"] = [
                {"quantity": d.quantity, "unit_price": d.unit_price, "total": d.quantity * d.unit_price}
                for d in extra
            ]
        if not outsource and not extra:
            entry["price_note"] = "制作/内部类任务，人力成本由前端财务中心核算，此处无直接价格"
        items.append(entry)

    return {"project": project.name, "matched": len(units), "items": items}


# ---------- 排期工具（只翻译参数，不算钱） ----------


@forge_agent.tool_plain
def propose_milestone_schedule(
    milestone_count: int,
    weight_curve: Literal["even", "frontLoaded", "backLoaded"],
) -> str:
    """提交里程碑排期方案参数。仅在用户明确要求切分里程碑/排期时调用。

    Args:
        milestone_count: 切分的里程碑段数（1~12 的整数）。
        weight_curve: 投入曲线。even=各段均摊，frontLoaded=前期投入大，backLoaded=后期投入大。
    """
    # 护栏: 参数非法快失败，让模型收到错误后自行修正
    if milestone_count < 1 or milestone_count > 12:
        raise ValueError("milestone_count 必须是 1~12 的整数")
    # 金额与日期由系统引擎（前端 scheduleByBudget）计算，这里只回执方案已提交
    return (
        f"方案参数已提交：{milestone_count} 段，曲线 {weight_curve}。"
        "系统已生成排期卡片供用户确认，无需重复罗列金额。"
    )
