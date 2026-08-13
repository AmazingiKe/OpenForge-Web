# Forge API - Flow Module - Work Units Router
# 工作单元 CRUD，含Detail联合操作

import uuid
from datetime import datetime, timedelta

from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select
from sqlalchemy import update, func
from sqlalchemy.orm import selectinload
from typing import List, Optional

from forge_core.logger import logger
from forge_server.core.database import get_session
from forge_server.modules.flow.models import (
    WorkUnit, WorkKindCategory, TimeSpan, WorkTimeLink,
    Project, ProductionDetail, OutsourceDetail,
    InternalDetail, ExtraDetail, TimelineLayoutPref
)
from forge_server.modules.organization.models import User
from forge_server.modules.flow.schemas import (
    WorkUnitCreate, WorkUnitUpdate, WorkUnitResponse, WorkUnitView,
    TimeSpanCreate, LinkedTimeSpanResponse
)
from forge_server.modules.flow.services import DetailServiceFactory
from forge_server.modules.flow.time_granularity import (
    decode_span_start,
    encode_span_start,
    encode_span_end,
)
from forge_server.modules.auth.constants import (
    PERM_FLOW_TIMELINE_EDIT,
    PERM_FLOW_TIMELINE_VIEW,
    PERM_FLOW_WORK_UNITS_VIEW,
)
from forge_server.modules.auth.guard import guarded_router
import json

# v4 资源声明式: 工作单元数据被工作单元页/时间线页共享读取,
# GET 用 any_of 跨资源放行; 时间段写操作归 FLOW.TIMELINE.EDIT
router = guarded_router("FLOW.WORK_UNITS", label="工作单元")


@router.patch(
    "/time-spans/{span_id}",
    any_of=[PERM_FLOW_TIMELINE_EDIT],
)
def update_time_span(
    span_id: str,
    update_data: dict,
    session: Session = Depends(get_session)
):
    """
    更新时间片的起止时间

    用于 Timeline 拖拽和 resize 操作后保存新的时间范围
    """
    span = session.get(TimeSpan, span_id)
    if not span:
        raise HTTPException(status_code=404, detail="TimeSpan未找到")

    # 更新字段（支持 start_at 和 end_at），将 ISO 字符串解析为 datetime
    def _parse_datetime(val):
        if isinstance(val, str):
            return datetime.fromisoformat(val.replace('Z', '+00:00'))
        return val

    if 'start_at' in update_data:
        span.start_at = _parse_datetime(update_data['start_at'])
    if 'end_at' in update_data:
        span.end_at = _parse_datetime(update_data['end_at'])

    # Touch 关联的 work_unit 以触发 updated_at 更新
    link = session.exec(
        select(WorkTimeLink).where(WorkTimeLink.time_span_id == span_id)
    ).first()
    if link:
        session.execute(
            update(WorkUnit).where(WorkUnit.id == link.work_unit_id).values(updated_at=func.now())
        )

    session.commit()
    session.refresh(span)

    return {
        'id': span.id,
        'start_at': span.start_at,
        'end_at': span.end_at,
        'is_active': span.is_active,
        'created_at': span.created_at,
        'updated_at': span.updated_at
    }


@router.get("", response_model=List[WorkUnitView], any_of=[PERM_FLOW_WORK_UNITS_VIEW, PERM_FLOW_TIMELINE_VIEW])
def get_work_units(
    project_id: Optional[str] = None,
    session: Session = Depends(get_session)
):
    """
    【核心接口】获取工作单元聚合视图。
    会自动解析每个任务的类型、排期时间片段、执行人信息以及业务扩展明细。

    性能优化：使用批量预加载替代 N+1 查询模式
    - 原先: 100条记录触发700+次DB查询
    - 现在: 固定8-10次批量查询
    """
    # Step 1: 获取所有 WorkUnit
    query = select(WorkUnit).where(WorkUnit.is_active == True)
    if project_id:
        query = query.where(WorkUnit.project_id == project_id)
    units = session.exec(query).all()

    if not units:
        return []

    # Step 2: 收集所有需要的外键 ID
    unit_ids = [u.id for u in units]
    work_kind_ids = list(set(u.work_kind_id for u in units if u.work_kind_id))
    project_ids = list(set(u.project_id for u in units if u.project_id))
    owner_ids = list(set(u.owner_id for u in units if u.owner_id))
    assignee_ids = list(set(u.assignee_id for u in units if u.assignee_id))
    user_ids = list(set(owner_ids + assignee_ids))

    # Step 3: 批量加载关联实体 (避免 N+1)
    kinds_map = {}
    if work_kind_ids:
        kinds = session.exec(
            select(WorkKindCategory).where(WorkKindCategory.id.in_(work_kind_ids))
        ).all()
        kinds_map = {k.id: k for k in kinds}

    # ✅ 优化：递归解析 detail_table_code（支持子类继承父级配置）
    # 建立所有 WorkKindCategory 的本地缓存以支持向上回溯
    all_kinds = session.exec(select(WorkKindCategory)).all()
    all_kinds_map = {k.id: k for k in all_kinds}
    
    resolved_codes: dict[str, str] = {}
    for kind_id in work_kind_ids:
        curr = all_kinds_map.get(kind_id)
        visited = set()
        while curr and curr.id not in visited:
            visited.add(curr.id)
            if curr.detail_table_code:
                resolved_codes[kind_id] = curr.detail_table_code
                break
            if not curr.parent_id:
                break
            curr = all_kinds_map.get(curr.parent_id)

    projects_map = {}
    if project_ids:
        projects = session.exec(
            select(Project).where(Project.id.in_(project_ids))
        ).all()
        projects_map = {p.id: p for p in projects}

    users_map = {}
    if user_ids:
        users = session.exec(
            select(User).where(User.id.in_(user_ids))
        ).all()
        users_map = {u.id: u for u in users}

    # Step 4: 批量加载 TimeLinks 和 TimeSpans
    # 读端只返回活跃段：软删段（link/span 任一 is_active=False）不进视图，
    # 否则前端刷新会把历史软删段画成「幽灵时间条」
    all_links = session.exec(
        select(WorkTimeLink).where(WorkTimeLink.work_unit_id.in_(unit_ids))
    ).all()
    links = [link for link in all_links if link.is_active]

    time_span_ids = list(set(link.time_span_id for link in links))
    spans_map = {}
    if time_span_ids:
        spans = session.exec(
            select(TimeSpan).where(TimeSpan.id.in_(time_span_ids))
        ).all()
        spans_map = {s.id: s for s in spans if s.is_active}

    # 构建 unit_id -> [(TimeSpan, WorkTimeLink)] 映射
    # 存 (span, link) 对而非裸 span：link 承载 ADR-0009 的 UI 布局，投影时一并带出
    unit_spans_map: dict[str, list] = {uid: [] for uid in unit_ids}
    for link in links:
        span = spans_map.get(link.time_span_id)
        if span:
            unit_spans_map[link.work_unit_id].append((span, link))

    # 确定性排序：link 查询无 order_by，不排序则 timeSpans[0] 跨请求不稳定
    # 口径对齐 time_span_service.get_batch_time_spans_for_work_units 的排序键
    for pairs in unit_spans_map.values():
        pairs.sort(key=lambda pair: (pair[0].start_at, pair[0].end_at, pair[1].id))

    # Step 5: 批量加载各类 Detail 表
    # 使用 resolved_codes 按 detail_table_code 分组 unit_ids
    code_to_units: dict[str, list[str]] = {}
    for unit in units:
        code = resolved_codes.get(unit.work_kind_id)
        if code:
            if code not in code_to_units:
                code_to_units[code] = []
            code_to_units[code].append(unit.id)

    details_map: dict[str, dict] = {}

    # R1: 统一 Detail 类型识别 - 在 detail 中添加 type 字段
    if 'PRODUCTION' in code_to_units:
        prod_details = session.exec(
            select(ProductionDetail).where(
                ProductionDetail.work_unit_id.in_(code_to_units['PRODUCTION'])
            )
        ).all()
        for d in prod_details:
            detail_dict = d.model_dump()
            detail_dict['type'] = 'PRODUCTION'  # 显式标识类型
            details_map[d.work_unit_id] = detail_dict

    if 'OUTSOURCE' in code_to_units:
        out_details = session.exec(
            select(OutsourceDetail).where(
                OutsourceDetail.work_unit_id.in_(code_to_units['OUTSOURCE'])
            )
        ).all()
        for d in out_details:
            detail_dict = d.model_dump()
            detail_dict['type'] = 'OUTSOURCE'  # 显式标识类型
            details_map[d.work_unit_id] = detail_dict

    if 'INTERNAL' in code_to_units:
        int_details = session.exec(
            select(InternalDetail).where(
                InternalDetail.work_unit_id.in_(code_to_units['INTERNAL'])
            )
        ).all()
        for d in int_details:
            detail_dict = d.model_dump()
            detail_dict['type'] = 'INTERNAL'  # 显式标识类型
            details_map[d.work_unit_id] = detail_dict

    if 'EXTRA' in code_to_units:
        ext_details = session.exec(
            select(ExtraDetail).where(
                ExtraDetail.work_unit_id.in_(code_to_units['EXTRA'])
            )
        ).all()
        for d in ext_details:
            detail_dict = d.model_dump()
            detail_dict['type'] = 'EXTRA'  # 显式标识类型
            details_map[d.work_unit_id] = detail_dict

    # Step 5.5: 无段任务观测（纯读，不写库）
    # 原「读时自愈」已前移到创建事务（_create_one 补默认段），GET 从此零副作用——
    # 否则并发 GET 会重复建段、轮询/缓存/重试都在隐性写库。
    # 此处只检测存量漏网（从未有过任何 link 的任务）并告警；
    # 修复走一次性脚本 scripts/server/forge_server/flow/backfill_default_spans.py
    unit_ids_with_any_link = {link.work_unit_id for link in all_links}
    for unit in units:
        if unit_spans_map.get(unit.id):
            continue
        if unit.id in unit_ids_with_any_link:
            continue
        logger.warning(
            f"work_unit 无任何排期段（从未有过 link）: id={unit.id} name={unit.name}，"
            "读端不再自愈，请运行 backfill_default_spans 脚本补段"
        )

    # Step 6: 组装视图列表
    view_list = []
    for unit in units:
        kind = kinds_map.get(unit.work_kind_id)
        # ✅ 补充解析出的 detail_table_code，确保前端分类正确
        if kind and not kind.detail_table_code:
            kind.detail_table_code = resolved_codes.get(unit.work_kind_id)

        project = projects_map.get(unit.project_id) if unit.project_id else None
        owner = users_map.get(unit.owner_id) if unit.owner_id else None
        assignee = users_map.get(unit.assignee_id) if unit.assignee_id else None
        # 把 (span, link) 对投影成带布局的 LinkedTimeSpanResponse（ADR-0009）
        linked_spans = [
            LinkedTimeSpanResponse(
                link_id=link.id,
                work_unit_id=link.work_unit_id,
                link_is_active=link.is_active,
                row_index=link.row_index,
                is_pinned=link.is_pinned,
                is_hidden=link.is_hidden,
                version=link.version,
                time_span=span,
            )
            for span, link in unit_spans_map.get(unit.id, [])
        ]
        detail = details_map.get(unit.id)

        view_list.append(WorkUnitView(
            unit=unit,
            kind=kind,
            time_spans=linked_spans,
            project=project,
            owner=owner,
            assignee=assignee,
            detail=detail
        ))

    return view_list


def _persist_work_unit(session, unit_data):
    """
    基础任务单元创建：落 WorkUnit 本体 + 默认 LayoutPref

    职责：任务本体持久化（不含明细、不含时间）
    场景：任何"创建一个任务"的起点
    可替换性：本体落库细节变更只改此处
    """
    db_unit = WorkUnit.model_validate(unit_data)
    session.add(db_unit)
    session.flush()  # 先落 unit，供后续 detail / link 外键引用

    default_pref = TimelineLayoutPref(
        id=str(uuid.uuid4()),
        work_unit_id=db_unit.id,
        row_index=None,
        is_pinned=False,
        is_hidden=False,
        version=1,
    )
    session.add(default_pref)
    return db_unit


def _create_time_span(session, span_data):
    """
    时间创建（独立原子）：仅落一条 TimeSpan

    职责：建一个物理时间片，不负责归属
    可替换性：时间片字段/校验变更只改此处
    约束：禁止暴露为对外接口；只能由组合层与 _bind_time_span 成对调用，
          否则会产生"无任务归属的孤儿时间"（见 ADR-0008）
    """
    time_span = TimeSpan.model_validate(span_data)
    session.add(time_span)
    session.flush()  # 拿到 id 供绑定
    return time_span


def _bind_time_span(session, work_unit_id, time_span_id, row_index=None):
    """
    时间绑定（独立原子）：建 WorkTimeLink 把时间片挂到任务

    职责：建立"任务 ← 时间"的归属关系
    可替换性：绑定关系/约束变更只改此处
    入参 row_index：需要落确定行号的场景（如切割）显式传入；缺省 None 交前端兜底排布
    """
    link = WorkTimeLink(
        id=str(uuid.uuid4()),
        work_unit_id=work_unit_id,
        time_span_id=time_span_id,
        is_active=True,
        row_index=row_index,
    )
    session.add(link)
    return link


def _create_one(session, unit_data, time_spans, service=None, work_kind_id=None, detail_data=None):
    """
    基础创建（组合）：创建一个完整任务 = 本体 + 明细 + 多段时间

    职责：把三个原子能力编排成"创建一个任务"的唯一单元
    场景：单建直接调用；批量循环调用本函数
    约束：时间走 create→bind 成对同事务，杜绝孤儿时间（见 ADR-0008）
    """
    db_unit = _persist_work_unit(session, unit_data)

    # 明细：work_kind 配了 detail 服务且有数据才建
    if service is not None and detail_data:
        try:
            service.create(
                session=session,
                work_unit_id=db_unit.id,
                semantic_kind_id=work_kind_id,
                detail_data=detail_data,
            )
        except ValueError as e:
            raise HTTPException(status_code=400, detail=f"Detail验证失败: {str(e)}")

    # 时间：可选附加，每段都"创建即绑定"
    incoming_spans = time_spans or []
    for span_data in incoming_spans:
        time_span = _create_time_span(session, span_data)
        _bind_time_span(session, db_unit.id, time_span.id)

    # 无排期则补默认段（原 get_work_units Step 5.5 读时自愈前移至此）：
    # 不变量「任务创建即有段」由创建事务原子保证，读路径从此零写入；
    # 默认段 = 创建日整天（上半天起 ～ 下半天止，落半天暗号网格，ADR-0014）
    if not incoming_spans:
        if db_unit.created_at:
            default_anchor = db_unit.created_at
        else:
            default_anchor = datetime.utcnow()
        anchor_date, _anchor_slot = decode_span_start(default_anchor)
        default_span_data = {
            "id": str(uuid.uuid4()),
            "start_at": encode_span_start(anchor_date, 0),
            "end_at": encode_span_end(anchor_date, 1),
            "is_active": True,
        }
        time_span = _create_time_span(session, default_span_data)
        _bind_time_span(session, db_unit.id, time_span.id)

    return db_unit


@router.post(
    "",
    response_model=List[WorkUnitResponse],
)
def create_work_unit(unit: WorkUnitCreate, session: Session = Depends(get_session)):
    """
    创建工作单元（纯机制入口）

    code 必填。业务规则全部下沉到各 DetailService 策略：
    - expand_create：批量展开（如 OUTSOURCE 多分类 1→N）
    - check_conflict：唯一性校验（如 PRODUCTION (project,code,step) 409）
    新增业务类型只需新增策略，本入口与工厂均无需改动。
    """
    if not (unit.code or "").strip():
        raise HTTPException(status_code=400, detail="code 必填，请填写任务编码")

    detail_table_code = DetailServiceFactory.get_detail_table_code_by_work_kind_id(
        session, unit.work_kind_id
    )

    # 无配置 detail 服务：只建任务本体（含可选时间），不建明细
    if not detail_table_code:
        unit_data = unit.model_dump(exclude={'detail', 'time_spans'})
        db_unit = _create_one(session, unit_data, unit.time_spans)
        session.commit()
        session.refresh(db_unit)
        return [db_unit]

    service = DetailServiceFactory.get_service_or_raise(detail_table_code)
    detail_payloads = service.expand_create(unit)  # 策略：1→N 展开
    is_batch = len(detail_payloads) > 1

    created_units = []
    for idx, detail_data in enumerate(detail_payloads):
        service.check_conflict(session, unit, detail_data)  # 策略：去重等唯一性校验

        if is_batch:
            # 批量：各自新 id + 序号名，不绑 time_spans（对齐原行为）
            unit_data = unit.model_dump(exclude={'detail', 'id', 'time_spans'})
            unit_data['id'] = str(uuid.uuid4())
            unit_data['name'] = f"{unit.name} ({idx + 1})"
            span_input = None
        else:
            # 单建：沿用前端 id（detail 外键对齐）+ time_spans
            unit_data = unit.model_dump(exclude={'detail', 'time_spans'})
            span_input = unit.time_spans

        # 批量 = 循环调用同一个「基础创建」单元
        db_unit = _create_one(
            session, unit_data, span_input,
            service=service, work_kind_id=unit.work_kind_id, detail_data=detail_data,
        )
        created_units.append(db_unit)

    session.commit()
    for u in created_units:
        session.refresh(u)
    return created_units


class LinkLayoutUpdate(BaseModel):
    """一条 bar(link) 的 UI 布局写入（ADR-0009）"""
    work_unit_id: str
    time_span_id: str
    row_index: Optional[int] = None
    is_pinned: Optional[bool] = None
    is_hidden: Optional[bool] = None


@router.patch(
    "/links/layout",
    any_of=[PERM_FLOW_TIMELINE_EDIT],
)
def update_link_layout(
    data: LinkLayoutUpdate,
    session: Session = Depends(get_session),
):
    """
    更新一条 bar(link) 的布局：行号/置顶/隐藏（ADR-0009）

    按 (work_unit_id, time_span_id) 定位 link —— 复合身份即一条 bar。
    只动 link 的布局字段，不碰 TimeSpan 时刻，与改时间写路径彻底解耦。
    """
    link = session.exec(
        select(WorkTimeLink)
        .where(WorkTimeLink.work_unit_id == data.work_unit_id)
        .where(WorkTimeLink.time_span_id == data.time_span_id)
    ).first()
    if not link:
        raise HTTPException(status_code=404, detail="时间线条目(link)未找到")

    if data.row_index is not None:
        link.row_index = data.row_index
    if data.is_pinned is not None:
        link.is_pinned = data.is_pinned
    if data.is_hidden is not None:
        link.is_hidden = data.is_hidden
    link.version += 1

    session.add(link)
    session.commit()
    session.refresh(link)
    return {
        "link_id": link.id,
        "work_unit_id": link.work_unit_id,
        "time_span_id": link.time_span_id,
        "row_index": link.row_index,
        "is_pinned": link.is_pinned,
        "is_hidden": link.is_hidden,
        "version": link.version,
    }


class AddTimeSpanRequest(BaseModel):
    """给已有任务追加一段时间（切割/多段场景）。row_index 必填非 null —— 落确定行号（ADR-0009）"""
    span_id: str
    start_at: str
    end_at: str
    row_index: int


@router.post(
    "/{unit_id}/time-spans",
    any_of=[PERM_FLOW_TIMELINE_EDIT],
)
def add_time_span(
    unit_id: str,
    data: AddTimeSpanRequest,
    session: Session = Depends(get_session),
):
    """
    给已有 WorkUnit 追加一段 TimeSpan + WorkTimeLink（切割/多段入口）

    按 span_id 幂等 upsert：已存在则恢复 is_active 并更新时刻（支持 redo），不存在则新建。
    row_index 由调用方给确定行号，绝不落 null。改时间走 update_time_span，本接口只管「增段」。
    """
    unit = session.get(WorkUnit, unit_id)
    if not unit:
        raise HTTPException(status_code=404, detail="工作单元未找到")

    def _parse_datetime(val):
        if isinstance(val, str):
            return datetime.fromisoformat(val.replace('Z', '+00:00'))
        return val

    start_at = _parse_datetime(data.start_at)
    end_at = _parse_datetime(data.end_at)

    # TimeSpan：按 id 幂等 —— redo 时同 id 恢复，避免重复物理段
    span = session.get(TimeSpan, data.span_id)
    if span:
        span.start_at = start_at
        span.end_at = end_at
        span.is_active = True
        session.add(span)
    else:
        span = _create_time_span(session, {
            'id': data.span_id,
            'start_at': start_at,
            'end_at': end_at,
            'is_active': True,
        })

    # WorkTimeLink：按 (unit, span) 幂等 —— 已存在则恢复并写确定行号，否则新建并落行号
    link = session.exec(
        select(WorkTimeLink)
        .where(WorkTimeLink.work_unit_id == unit_id)
        .where(WorkTimeLink.time_span_id == data.span_id)
    ).first()
    if link:
        link.is_active = True
        link.row_index = data.row_index
        session.add(link)
    else:
        link = _bind_time_span(session, unit_id, data.span_id, row_index=data.row_index)

    session.commit()
    session.refresh(span)
    session.refresh(link)
    return {
        'span_id': span.id,
        'work_unit_id': unit_id,
        'start_at': span.start_at,
        'end_at': span.end_at,
        'is_active': span.is_active,
        'row_index': link.row_index,
    }


class SetSpanActiveRequest(BaseModel):
    """软删 / 恢复一段时间（撤销 / 重做用）"""
    is_active: bool


@router.patch(
    "/spans/{span_id}/active",
    any_of=[PERM_FLOW_TIMELINE_EDIT],
)
def set_span_active(
    span_id: str,
    data: SetSpanActiveRequest,
    session: Session = Depends(get_session),
):
    """
    软删 / 恢复一段时间：同步设 TimeSpan 与其 WorkTimeLink 的 is_active

    场景：切割的撤销（软删新增段）/ 重做（恢复）。不物理删除，合零删除铁律。
    """
    span = session.get(TimeSpan, span_id)
    if not span:
        raise HTTPException(status_code=404, detail="TimeSpan未找到")

    span.is_active = data.is_active
    session.add(span)

    links = session.exec(
        select(WorkTimeLink).where(WorkTimeLink.time_span_id == span_id)
    ).all()
    for link in links:
        link.is_active = data.is_active
        session.add(link)

    session.commit()
    return {'span_id': span_id, 'is_active': data.is_active}


@router.delete("/{unit_id}")
def delete_work_unit(unit_id: str, session: Session = Depends(get_session)):
    """
    删除工作单元并清理其关联的排期链路和Detail数据

    会自动根据work_kind_id查找并删除对应的Detail记录
    """
    unit = session.get(WorkUnit, unit_id)
    if not unit:
        raise HTTPException(status_code=404, detail="工作单元未找到")

    # 1. 物理清理排期关联 (Link)
    links = session.exec(select(WorkTimeLink).where(
        WorkTimeLink.work_unit_id == unit_id)).all()
    for link in links:
        session.delete(link)

    # 2. 清理Detail扩展表数据
    detail_table_code = DetailServiceFactory.get_detail_table_code_by_work_kind_id(
        session, unit.work_kind_id
    )
    if detail_table_code:
        service = DetailServiceFactory.get_service(detail_table_code)
        if service:
            service.delete_by_work_unit_id(session, unit_id)

    session.delete(unit)
    session.commit()
    return {"message": "删除成功"}


@router.patch(
    "/{unit_id}",
    response_model=WorkUnitResponse,
)
def update_work_unit(
    unit_id: str,
    update_data: WorkUnitUpdate,
    session: Session = Depends(get_session)
):
    """
    更新工作单元（支持联合更新Detail）

    如果请求中包含detail字段，会根据work_kind_id自动解析对应的Detail类型，
    并在同一事务中更新（或创建）Detail记录。
    """
    unit = session.get(WorkUnit, unit_id)
    if not unit:
        raise HTTPException(status_code=404, detail="工作单元未找到")

    if update_data.code is not None and not (update_data.code or "").strip():
        raise HTTPException(status_code=400, detail="code 必填，请填写任务编码")

    # 1. 更新WorkUnit基础字段
    update_dict = update_data.model_dump(
        exclude_unset=True, exclude={'detail', 'time_spans'})
    for key, value in update_dict.items():
        setattr(unit, key, value)
    session.add(unit)

    # 2. 如果提供了time_spans，按 span_id 三路差量（命中复活 / 新增建段 / 缺席软删）
    # ⚠️ 零删除铁律：link 一律不物理删除。link id 稳定 → 撤销栈引用不失效，
    #    布局(row_index 等)原地保留，无需快照回迁。改时间的常规路径仍走
    #    update_time_span(只改时刻、不动 link)，此处仅为多段增删兜底。
    if update_data.time_spans:
        links = session.exec(
            select(WorkTimeLink).where(WorkTimeLink.work_unit_id == unit_id)
        ).all()
        links_by_span: dict[str, WorkTimeLink] = {
            link.time_span_id: link for link in links
        }
        incoming_span_ids = {span_data.id for span_data in update_data.time_spans}

        def _parse_datetime(val):
            if isinstance(val, str):
                return datetime.fromisoformat(val.replace('Z', '+00:00'))
            return val

        # 缺席段：软删 link + span（口径对齐 set_span_active，读端过滤后自然隐身）
        for link in links:
            if link.time_span_id in incoming_span_ids:
                continue
            link.is_active = False
            session.add(link)
            absent_span = session.get(TimeSpan, link.time_span_id)
            if absent_span:
                absent_span.is_active = False
                session.add(absent_span)

        # 命中/新增段：span 按 id 幂等 upsert（口径对齐 add_time_span），link 复活或新建
        for span_data in update_data.time_spans:
            span_id = span_data.id
            span = session.get(TimeSpan, span_id)
            if span:
                span.start_at = _parse_datetime(span_data.start_at)
                span.end_at = _parse_datetime(span_data.end_at)
                # 出现在 incoming 即视为活跃：覆盖历史软删，支持 redo 同 id 复活
                span.is_active = True
                session.add(span)
            else:
                time_span = TimeSpan(
                    id=span_id,
                    start_at=_parse_datetime(span_data.start_at),
                    end_at=_parse_datetime(span_data.end_at),
                    is_active=getattr(span_data, 'is_active', True)
                )
                session.add(time_span)

            existing_link = links_by_span.get(span_id)
            if existing_link:
                existing_link.is_active = True
                session.add(existing_link)
            else:
                _bind_time_span(session, unit_id, span_id)

    # 3. 如果提供了detail，联合更新Detail记录
    if update_data.detail is not None:
        # 使用更新后的work_kind_id（如果有的话）
        work_kind_id = update_data.work_kind_id or unit.work_kind_id
        detail_table_code = DetailServiceFactory.get_detail_table_code_by_work_kind_id(
            session, work_kind_id
        )

        if detail_table_code:
            service = DetailServiceFactory.get_service_or_raise(
                detail_table_code)
            try:
                # 使用upsert：如果存在则更新，否则创建
                service.upsert(
                    session=session,
                    work_unit_id=unit_id,
                    semantic_kind_id=work_kind_id,
                    detail_data=update_data.detail
                )
            except ValueError as e:
                raise HTTPException(
                    status_code=400, detail=f"Detail验证失败: {str(e)}")

    session.commit()
    session.refresh(unit)
    return unit
