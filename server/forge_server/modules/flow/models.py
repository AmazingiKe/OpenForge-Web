# Forge Flow Module - Models
# Flow 流程管理相关模型

from sqlmodel import SQLModel, Field, ARRAY, String, Text
from sqlalchemy import Column, Index, func
from datetime import datetime
from typing import Optional, List


class Project(SQLModel, table=True):
    """制作项目主体表"""
    __tablename__ = "projects"
    
    id: str = Field(primary_key=True, index=True)
    project_type_id: Optional[str] = Field(default=None, foreign_key="project_type_categories.id", nullable=True)
    name: str = Field(nullable=False)                # 项目名称
    code: str = Field(nullable=False, unique=True)   # 项目唯一编码 (SCB 等)
    oa_code: Optional[str] = Field(nullable=True)    # 对接 OA 系统编码
    is_active: bool = Field(default=True)            # 活跃状态 (归档后为 False)
    budget: float = Field(default=0)                 # 总预算
    spent: Optional[float] = Field(default=0)        # 已花费成本
    color_theme: Optional[str] = Field(nullable=True)  # 项目主色调
    start_date: Optional[str] = Field(nullable=True)
    delivery_date: Optional[str] = Field(nullable=True)
    # PM/PD 负责人列表
    pm_lead_ids: Optional[List[str]] = Field(sa_column=Column(ARRAY(String)), default_factory=list)
    pd_lead_ids: Optional[List[str]] = Field(sa_column=Column(ARRAY(String)), default_factory=list)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class ProjectTypeCategory(SQLModel, table=True):
    """ÏîÄ¿ÀàÐÍ·ÖÀà±í"""
    __tablename__ = "project_type_categories"

    id: str = Field(primary_key=True, index=True)
    code: str = Field(nullable=False, unique=True, index=True)
    name: str = Field(nullable=False)
    name_en: Optional[str] = Field(nullable=True)
    short_name: Optional[str] = Field(nullable=True)
    note: Optional[str] = Field(nullable=True)
    sort: int = Field(default=0)
    is_active: bool = Field(default=True)
    is_system: bool = Field(default=False)
    color: Optional[str] = Field(nullable=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class PipelineStep(SQLModel, table=True):
    """制作环节定义 (Pipeline Steps，如资产、动画、灯光)

    设计原则：
    - 树结构即主分类 / 子分类（不需要额外 scope）
    - code：稳定英文全称（系统硬编码，不可修改）
    - shorten：英文缩写（用于 UI / 文件夹名）
    - is_group：父集 / 分组节点，不可直接创建任务
    - 文件夹结构、项目模板：由独立系统管理，不在此定义
    """
    __tablename__ = "pipeline_steps"

    id: str = Field(primary_key=True, index=True)
    parent_id: Optional[str] = Field(nullable=True)
    code: str = Field(nullable=False)                # 稳定英文全称 (ANIMATION/COMPOSITING)
    shorten: Optional[str] = Field(nullable=True)    # 英文缩写 (ANI/COMP/FX)
    name: str = Field(nullable=False)                # 展示名称（中文）
    name_en: Optional[str] = Field(nullable=True)    # 可选英文展示名
    materialized_path: str = Field(nullable=False)   # 物化路径（层级快速查询）
    is_group: bool = Field(default=False)            # 是否为分组节点（父集）
    is_active: bool = Field(default=True)
    is_system: bool = Field(default=False)
    color: Optional[str] = Field(nullable=True)      # UI 标识色
    icon: Optional[str] = Field(nullable=True)       # 图标标识
    note: Optional[str] = Field(nullable=True)       # 制作说明 / 标准 / 备注
    sort: int = Field(default=0)                     # 排序权重
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class PipelineTemplate(SQLModel, table=True):
    """制作环节预设 (Pipeline Templates)

    一组有序环节的具名组合，供批量新建套用。
    设计原则：
    - 全局共享：不绑业务子类（semantic_kind），所有制作子类共用一套预设
    - step_ids：有序环节 id 列表（引用 pipeline_steps.id），取代脆弱的 shorten 字符串匹配
    """
    __tablename__ = "pipeline_templates"

    id: str = Field(primary_key=True, index=True)
    name: str = Field(nullable=False)                # 预设展示名
    # 有序环节 id 列表（引用 pipeline_steps.id）；与 projects.pm_lead_ids 同款 ARRAY 存法
    step_ids: Optional[List[str]] = Field(sa_column=Column(ARRAY(String)), default_factory=list)
    is_active: bool = Field(default=True)            # 软删 / 停用
    sort: int = Field(default=0)                     # 预设自身排序
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class WorkKindCategory(SQLModel, table=True):
    """业务原子分类表 - 用于定义任务的"性格"与底层约束"""
    __tablename__ = "work_kind_categories"

    id: str = Field(primary_key=True, index=True)
    name: str = Field(nullable=False)                # 显示名称 (例: VFX 镜头)
    name_en: Optional[str] = Field(nullable=True)    # 英文名称
    short_name: Optional[str] = Field(nullable=True) # 简称
    code: str = Field(nullable=False)                # 编码 (例: SHOT_VFX)
    parent_id: Optional[str] = Field(nullable=True, foreign_key="work_kind_categories.id")
    is_group: bool = Field(default=False)            # 是否为分组节点
    materialized_path: str = Field(nullable=False)
    depth: int = Field(nullable=False)               # 层级深度
    sort: int = Field(default=0)

    # 行为约束开关
    requires_time_span: bool = Field(default=False)  # 必须具备排期方可创建
    allows_time_span: bool = Field(default=True)     # 允许在时间轴视图展示
    requires_project: bool = Field(default=False)    # 必须挂载到项目
    requires_assignee: bool = Field(default=False)   # 必须分配执行人
    is_billable: bool = Field(default=True)          # 参与统计成本

    # 扩展详情表映射识别码 (PRODUCTION/OUTSOURCE/INTERNAL/EXTRA)
    detail_table_code: Optional[str] = Field(nullable=True)

    note: Optional[str] = Field(nullable=True)
    color: Optional[str] = Field(nullable=True)
    icon: Optional[str] = Field(nullable=True)       # 子业务图标标识（如 lucide 图标名）
    default_duration_days: Optional[int] = Field(nullable=True)  # 新建该类型任务时的默认排期天数
    is_system: bool = Field(default=False)
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class WorkUnit(SQLModel, table=True):
    """工作单元表 - 系统所有任务、事项的逻辑主体"""
    __tablename__ = "work_units"
    # 复合索引: 支撑 "按项目取去重 code list" 读端 (过滤 project_id + distinct/排序 code 一把覆盖)
    __table_args__ = (
        Index("ix_work_units_project_id_code", "project_id", "code"),
    )

    id: str = Field(primary_key=True, index=True)
    name: str = Field(nullable=False)                # 任务标题
    code: Optional[str] = Field(nullable=True)       # 业务标识 (镜号等)
    note: Optional[str] = Field(nullable=True)
    work_kind_id: str = Field(foreign_key="work_kind_categories.id", nullable=False)  # 关联"性格"
    status_id: str = Field(nullable=False)           # 当前状态 (FK 到字典)
    project_id: Optional[str] = Field(foreign_key="projects.id", nullable=True)       # 所属项目
    owner_id: Optional[str] = Field(foreign_key="users.id", nullable=True)            # 责任人
    assignee_id: Optional[str] = Field(foreign_key="users.id", nullable=True)         # 执行人
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class TimeSpan(SQLModel, table=True):
    """排期时间片 - 记录一个物理上的起止时间点"""
    __tablename__ = "time_spans"
    
    id: str = Field(primary_key=True, index=True)
    start_at: datetime = Field(nullable=False, index=True)       # 本片段开始时刻
    end_at: datetime = Field(nullable=False, index=True)         # 本片段截止时刻
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class WorkTimeLink(SQLModel, table=True):
    """解耦关联表 - 连结 工作单元 与 排期时间片

    职责：一条 link = 时间线上一条 bar 的权威身份(任务×时段)
    场景：多段任务每段各自成条；行号/置顶/隐藏等 UI 布局随 bar 持久化(ADR-0009)
    可替换性：布局字段下沉自旧 timeline_layout_prefs 影子表，后者停用保留
    """
    __tablename__ = "work_time_links"

    id: str = Field(primary_key=True, index=True)
    work_unit_id: str = Field(foreign_key="work_units.id", nullable=False, index=True)
    time_span_id: str = Field(foreign_key="time_spans.id", nullable=False, index=True)
    is_active: bool = Field(default=True)
    # --- UI 布局（ADR-0009 下沉自 TimelineLayoutPref，前端直读不跑泳池算法）---
    row_index: Optional[int] = Field(default=None, nullable=True)  # 持久化行号；空则由前端兜底排布
    is_pinned: bool = Field(default=False)                          # 置顶
    is_hidden: bool = Field(default=False)                          # 隐藏
    version: int = Field(default=1)                                 # 布局写入乐观锁
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class TimelineLayoutPref(SQLModel, table=True):
    """UI 展示视角偏好信息 (用于记录用户在排期表上的拖拽行号等)"""
    __tablename__ = "timeline_layout_prefs"
    
    id: str = Field(primary_key=True, index=True)
    work_unit_id: str = Field(foreign_key="work_units.id", nullable=False, unique=True)
    row_index: Optional[int] = Field(nullable=True)  # 偏好在第几行
    is_pinned: bool = Field(default=False)           # 置顶
    is_hidden: bool = Field(default=False)           # 隐藏
    is_active: bool = Field(default=True)
    note: Optional[str] = Field(nullable=True)
    version: int = Field(default=1)                  # 并发控制版本
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


# =============================================================================
# [明细表] 针对不同业务类型的扩展详情表
# =============================================================================

class ProductionDetail(SQLModel, table=True):
    """【制作类】业务的详细参数表"""
    __tablename__ = "work_production_details"
    
    id: str = Field(primary_key=True, index=True)
    work_unit_id: str = Field(foreign_key="work_units.id", nullable=False)
    semantic_kind_id: str = Field(foreign_key="work_kind_categories.id", nullable=False)
    item_name: str = Field(nullable=True, default='')  # 对象标识（渐进废弃，新建传空）
    pipeline_step_id: Optional[str] = Field(nullable=True)  # 工艺环节（业务必填，service 层强制）
    priority: int = Field(default=3)                 # 制作优先级
    target_version: Optional[str] = Field(nullable=True)  # 交付目标版本
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class OutsourceDetail(SQLModel, table=True):
    """【外包类】业务的订单明细表"""
    __tablename__ = "work_outsource_details"

    id: str = Field(primary_key=True, index=True)
    work_unit_id: str = Field(foreign_key="work_units.id", nullable=False, index=True)  # 添加索引

    # ✅ 修复：semantic_kind_id 应该指向 work_kind_categories（业务大类，如 OUTSOURCE）
    semantic_kind_id: str = Field(foreign_key="work_kind_categories.id", nullable=False)

    # ✅ 新增：outsource_category_id 指向 outsource_categories（具体制作环节，如 COMPOSITING）
    outsource_category_id: Optional[List[str]] = Field(default=None, sa_column=Column(ARRAY(String)))

    vendor_id: Optional[str] = Field(foreign_key="vendors.id", nullable=True, index=True)  # 外包商 + 索引
    quantity: float = Field(default=0)               # 发包量
    unit_price: float = Field(default=0)             # 单价
    # total_price 已移除 - 前端实时计算 quantity * unit_price
    currency: str = Field(default="CNY")
    contract_id: Optional[str] = Field(nullable=True, index=True)  # 关联合同号 + 索引
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class InternalDetail(SQLModel, table=True):
    """【内部事务类】会议、假勤、行政事项表"""
    __tablename__ = "work_internal_details"
    
    id: str = Field(primary_key=True, index=True)
    work_unit_id: str = Field(foreign_key="work_units.id", nullable=False)
    semantic_kind_id: str = Field(foreign_key="work_kind_categories.id", nullable=False)
    # 参与人名单列表
    attendee_ids: Optional[List[str]] = Field(sa_column=Column(ARRAY(String)), default_factory=list)
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class ExtraDetail(SQLModel, table=True):
    """【额外开支类】杂项报销、采购、报账表"""
    __tablename__ = "work_extra_details"
    
    id: str = Field(primary_key=True, index=True)
    work_unit_id: str = Field(foreign_key="work_units.id", nullable=False)
    semantic_kind_id: str = Field(foreign_key="work_kind_categories.id", nullable=False)
    quantity: float = Field(default=1)                 # 数量
    unit_price: float = Field(default=0)             # 单价
    currency: str = Field(default="CNY")
    supplier: Optional[str] = Field(default=None, nullable=True)   # 收款对象（时间由 time_spans 承载）
    category_code: Optional[str] = Field(default=None, nullable=True)  # 财务科目码
    invoice: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))  # 发票/凭证
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})
