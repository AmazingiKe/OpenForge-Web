# Forge Flow Module - Schemas
# Flow 流程管理相关的 Pydantic schemas

from sqlmodel import SQLModel
from typing import Optional, List
from datetime import datetime
from pydantic import model_validator

from forge_server.modules.flow.time_granularity import (
    is_on_grid_start,
    is_on_grid_end,
    validate_span_grid,
)


# =============================================================================
# Project Schemas
# =============================================================================

class ProjectBase(SQLModel):
    """项目主体 引用形态基础模型 (登录即读, 财务字段见 ProjectFinancialsResponse)"""
    name: str
    code: str
    project_type_id: Optional[str] = None
    oa_code: Optional[str] = None
    is_active: bool = True
    color_theme: Optional[str] = None
    start_date: Optional[str] = None
    delivery_date: Optional[str] = None
    pm_lead_ids: Optional[List[str]] = []
    pd_lead_ids: Optional[List[str]] = []


class ProjectCreate(ProjectBase):
    """创建项目 (写端归 PROJECTS.EDIT, 可带预算)"""
    id: str
    budget: float = 0


class ProjectUpdate(SQLModel):
    """修改项目"""
    name: Optional[str] = None
    code: Optional[str] = None
    project_type_id: Optional[str] = None
    oa_code: Optional[str] = None
    is_active: Optional[bool] = None
    budget: Optional[float] = None
    color_theme: Optional[str] = None
    start_date: Optional[str] = None
    delivery_date: Optional[str] = None
    pm_lead_ids: Optional[List[str]] = None
    pd_lead_ids: Optional[List[str]] = None


class ProjectResponse(ProjectBase):
    """项目 响应模型 (引用形态, 不含财务字段)"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class ProjectFinancialsResponse(SQLModel):
    """项目财务字段读端 (FINANCIAL.VIEW 把门, 与引用形态分离)"""
    id: str
    budget: float


# =============================================================================
# Project Type Category Schemas
# =============================================================================

class ProjectTypeCategoryBase(SQLModel):
    code: str
    name: str
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    note: Optional[str] = None
    sort: int = 0
    is_active: bool = True
    is_system: bool = False
    color: Optional[str] = None


class ProjectTypeCategoryCreate(ProjectTypeCategoryBase):
    id: str


class ProjectTypeCategoryUpdate(SQLModel):
    code: Optional[str] = None
    name: Optional[str] = None
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    note: Optional[str] = None
    sort: Optional[int] = None
    is_active: Optional[bool] = None
    is_system: Optional[bool] = None
    color: Optional[str] = None


class ProjectTypeCategoryResponse(ProjectTypeCategoryBase):
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# PipelineStep Schemas
# =============================================================================

class PipelineStepBase(SQLModel):
    """制作环节 基础模型"""
    parent_id: Optional[str] = None
    code: str
    shorten: Optional[str] = None
    name: str
    name_en: Optional[str] = None
    materialized_path: Optional[str] = None  # 后端自动计算，前端无需传递
    is_group: bool = False
    is_active: bool = True
    is_system: bool = False
    color: Optional[str] = None
    icon: Optional[str] = None
    note: Optional[str] = None
    sort: int = 0


class PipelineStepCreate(PipelineStepBase):
    """创建环节"""
    id: str


class PipelineStepUpdate(SQLModel):
    """修改环节（materialized_path 不允许前端传递，统一由后端基于 parent_id/code 重算）"""
    parent_id: Optional[str] = None
    code: Optional[str] = None
    shorten: Optional[str] = None
    name: Optional[str] = None
    name_en: Optional[str] = None
    is_group: Optional[bool] = None
    is_active: Optional[bool] = None
    is_system: Optional[bool] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    note: Optional[str] = None
    sort: Optional[int] = None


class PipelineStepResponse(PipelineStepBase):
    """环节 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class PipelineTemplateBase(SQLModel):
    """制作环节预设 基础模型"""
    name: str
    step_ids: List[str] = []          # 有序环节 id 列表
    is_active: bool = True
    sort: int = 0


class PipelineTemplateCreate(PipelineTemplateBase):
    """创建预设"""
    id: str


class PipelineTemplateUpdate(SQLModel):
    """修改预设（字段级 patch，未传不动）"""
    name: Optional[str] = None
    step_ids: Optional[List[str]] = None
    is_active: Optional[bool] = None
    sort: Optional[int] = None


class PipelineTemplateResponse(PipelineTemplateBase):
    """预设 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# WorkKindCategory Schemas
# =============================================================================

class WorkKindCategoryBase(SQLModel):
    """业务原子分类 基础模型 (定义任务行为与约束)"""
    name: str
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    code: str
    parent_id: Optional[str] = None
    is_group: bool = False
    materialized_path: str
    depth: int
    sort: int = 0
    requires_time_span: bool = False
    allows_time_span: bool = True
    requires_project: bool = False
    requires_assignee: bool = False
    is_billable: bool = True
    detail_table_code: Optional[str] = None
    note: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    default_duration_days: Optional[int] = None
    is_system: bool = False
    is_active: bool = True


class WorkKindCategoryCreate(WorkKindCategoryBase):
    """创建业务原子"""
    id: str


class WorkKindCategoryUpdate(SQLModel):
    """修改业务原子配置"""
    name: Optional[str] = None
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    code: Optional[str] = None
    parent_id: Optional[str] = None
    is_group: Optional[bool] = None
    materialized_path: Optional[str] = None
    depth: Optional[int] = None
    sort: Optional[int] = None
    requires_time_span: Optional[bool] = None
    allows_time_span: Optional[bool] = None
    requires_project: Optional[bool] = None
    requires_assignee: Optional[bool] = None
    is_billable: Optional[bool] = None
    detail_table_code: Optional[str] = None
    note: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    default_duration_days: Optional[int] = None
    is_system: Optional[bool] = None
    is_active: Optional[bool] = None


class WorkKindCategoryResponse(WorkKindCategoryBase):
    """业务原子分类 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# TimeSpan Schemas
# =============================================================================

class TimeSpanBase(SQLModel):
    """物理排期片 基础模型"""
    start_at: datetime
    end_at: datetime
    is_active: bool = True


class TimeSpanCreate(TimeSpanBase):
    """新增排期片（写入快速失败：时刻必须落在半天暗号网格，ADR-0014；校验只挂写端，读端容忍历史编码）"""
    id: str

    @model_validator(mode="after")
    def _validate_half_day_grid(self):
        validate_span_grid(self.start_at, self.end_at)
        return self


class TimeSpanUpdate(SQLModel):
    """修改排期片时间（部分更新：仅校验提交的端点落网格）"""
    start_at: Optional[datetime] = None
    end_at: Optional[datetime] = None
    is_active: Optional[bool] = None

    @model_validator(mode="after")
    def _validate_half_day_grid(self):
        if self.start_at is not None and not is_on_grid_start(self.start_at):
            raise ValueError(
                f"start_at 不在半天网格上（合法 UTC 时刻：00:00:00.000 / 12:00:00.000）：{self.start_at.isoformat()}"
            )
        if self.end_at is not None and not is_on_grid_end(self.end_at):
            raise ValueError(
                f"end_at 不在半天网格上（合法 UTC 时刻：11:59:59.999 / 23:59:59.999）：{self.end_at.isoformat()}"
            )
        return self


class TimeSpanResponse(TimeSpanBase):
    """排期片 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class BatchWorkUnitTimeSpansRequest(SQLModel):
    """按 work unit 批量获取时间片"""
    work_unit_ids: List[str]
    include_inactive: bool = False


class BatchWorkUnitTimeSpansRangeRequest(BatchWorkUnitTimeSpansRequest):
    """按 work unit + 时间窗口批量获取时间片"""
    start_at: datetime
    end_at: datetime


class LinkedTimeSpanResponse(SQLModel):
    """带 link 元数据的时间片

    职责：一条记录 = 时间线一条 bar（任务×时段 + 其 UI 布局）
    场景：WorkUnitView 渲染多段；前端直读 row_index 不跑泳池算法（ADR-0009）
    可替换性：布局字段下沉自旧 timeline_layout_prefs
    """
    link_id: str
    work_unit_id: str
    link_is_active: bool = True
    # --- UI 布局（ADR-0009，随 bar 持久化）---
    row_index: Optional[int] = None
    is_pinned: bool = False
    is_hidden: bool = False
    version: int = 1
    time_span: TimeSpanResponse


class WorkUnitTimeSpansSummary(SQLModel):
    """单个 work unit 的排期汇总"""
    work_unit_id: str
    summary_start_at: Optional[datetime] = None
    summary_end_at: Optional[datetime] = None
    total_duration_seconds: int = 0
    span_count: int = 0
    active_span_count: int = 0
    time_spans: List[LinkedTimeSpanResponse] = []


# =============================================================================
# WorkUnit Schemas
# =============================================================================

class WorkUnitBase(SQLModel):
    """工作单元 (任务主体) 基础模型"""
    name: str
    code: Optional[str] = None
    note: Optional[str] = None
    work_kind_id: str
    status_id: str
    project_id: Optional[str] = None
    owner_id: Optional[str] = None
    assignee_id: Optional[str] = None
    is_active: bool = True


class WorkUnitCreate(WorkUnitBase):
    """创建任务单（支持联合创建Detail和TimeSpans）"""
    id: str
    detail: Optional[dict] = None  # 可选：联合创建时传入Detail数据
    time_spans: Optional[List[TimeSpanCreate]] = None  # 可选：联合创建时传入TimeSpan数据


class WorkUnitUpdate(SQLModel):
    """修改任务单详情（支持联合更新Detail和TimeSpans）"""
    name: Optional[str] = None
    code: Optional[str] = None
    note: Optional[str] = None
    work_kind_id: Optional[str] = None
    status_id: Optional[str] = None
    project_id: Optional[str] = None
    owner_id: Optional[str] = None
    assignee_id: Optional[str] = None
    is_active: Optional[bool] = None
    detail: Optional[dict] = None  # 可选：联合更新时传入Detail数据
    time_spans: Optional[List[TimeSpanCreate]] = None  # 可选：联合更新时传入TimeSpan（使用前端提供的UUID）


class WorkUnitResponse(WorkUnitBase):
    """任务单 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# WorkTimeLink Schemas
# =============================================================================

class WorkTimeLinkBase(SQLModel):
    """工作单元与时间片的关联桥接"""
    work_unit_id: str
    time_span_id: str
    is_active: bool = True


class WorkTimeLinkCreate(WorkTimeLinkBase):
    """建立排期关联"""
    id: str


class WorkTimeLinkResponse(WorkTimeLinkBase):
    """排期关联 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# Detail Schemas
# =============================================================================

class ProductionDetailBase(SQLModel):
    """【制作明细】"""
    work_unit_id: str
    semantic_kind_id: str
    item_name: Optional[str] = None     # 渐进废弃，新建可不传
    pipeline_step_id: Optional[str] = None  # 业务必填，service 层强制校验
    priority: int = 3
    target_version: Optional[str] = None
    is_active: bool = True


class ProductionDetailResponse(ProductionDetailBase):
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class OutsourceDetailBase(SQLModel):
    """【外包明细】"""
    work_unit_id: str
    semantic_kind_id: str
    outsource_category_id: Optional[List[str]] = None
    vendor_id: Optional[str] = None
    quantity: float = 0
    unit_price: float = 0
    currency: str = "CNY"
    contract_id: Optional[str] = None
    is_active: bool = True


class OutsourceDetailResponse(OutsourceDetailBase):
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class InternalDetailBase(SQLModel):
    """【内部事务明细】排期时间由 time_spans 承载"""
    work_unit_id: str
    semantic_kind_id: str
    attendee_ids: List[str] = []
    is_active: bool = True


class InternalDetailResponse(InternalDetailBase):
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class ExtraDetailBase(SQLModel):
    """【额外收支明细】时间由 time_spans 承载"""
    work_unit_id: str
    semantic_kind_id: str
    quantity: float = 1.0 # 数量
    unit_price: float = 0.0 # 单价；总金额由前端用 quantity × unit_price 计算，不存储
    currency: str = "CNY"
    supplier: Optional[str] = None
    category_code: Optional[str] = None
    invoice: Optional[str] = None
    is_active: bool = True


class ExtraDetailResponse(ExtraDetailBase):
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# 复合聚合视图模型
# =============================================================================

class WorkUnitView(SQLModel):
    """工作单元聚合视图 - 包含全部关联信息供 UI 渲染"""
    unit: WorkUnitResponse                  # 任务基础信息
    kind: Optional[WorkKindCategoryResponse] = None  # 业务原子属性（work_kind 被删时可为空）
    time_spans: List[LinkedTimeSpanResponse] = []  # 关联的所有排期片（含 link 布局，ADR-0009）
    project: Optional[ProjectResponse] = None  # 所属项目
    owner: Optional["UserResponse"] = None     # 责任人
    assignee: Optional["UserResponse"] = None  # 执行人
    detail: Optional[dict] = None           # 动态扩展详情


# 导入 UserResponse 用于 WorkUnitView
from forge_server.modules.organization.schemas import UserResponse
