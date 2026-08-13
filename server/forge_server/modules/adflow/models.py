# Forge AdFlow Module - Models
# 4 张独立表：项目 / 标签 / 任务 / 用户姓名映射
# 职责：物理隔离 forge 主表，命名向 forge 对齐，预埋迁移钩子
# 场景：老板 AdFlow 广告排期工具持久化
# 可替换性：迁移到 forge 主表时，通过 forge_*_id 钩子定位回填

from datetime import datetime
from typing import Optional

from sqlalchemy import func
from sqlmodel import Field, SQLModel


class AdFlowProject(SQLModel, table=True):
    """AdFlow 项目主体表（对标未来的 forge Project）"""
    __tablename__ = "adflow_projects"

    id: str = Field(primary_key=True, index=True)
    name: str = Field(nullable=False)                    # 项目名（如：华为Mate70新品TVC）
    client: Optional[str] = Field(default=None)          # 客户/品牌
    code: Optional[str] = Field(default=None, index=True)  # 预留对齐 forge Project.code
    start_date: datetime = Field(nullable=False)         # 项目起始
    end_date: datetime = Field(nullable=False)           # 项目截止

    # 创建者（可选关联 forge User）
    owner_user_id: Optional[str] = Field(default=None, foreign_key="users.id", index=True)

    # 项目类型：老板 HTML 内置枚举字面值（live-action / cg / ...）
    # 与 forge 主表 project_type_categories 解耦：HTML 是硬编码渲染逻辑，
    # 字典 code 与之对齐前不强制 FK，避免脏数据
    project_type: str = Field(default="live-action", index=True)

    # 预埋钩子：未来对接 forge 主表字典时填入 project_type_categories.id
    project_type_id: Optional[str] = Field(
        default=None,
        foreign_key="project_type_categories.id",
        index=True,
    )

    # 项目色板 key：仅存 'gray'/'blue'/... 等键名，色值由前端硬编码映射
    color_theme: str = Field(default="gray")

    # 迁移钩子：迁移到 forge 主表后填入对应 Project.id
    forge_project_id: Optional[str] = Field(default=None, index=True)

    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class AdFlowTag(SQLModel, table=True):
    """AdFlow 环节标签字典（对标未来的 forge PipelineStep）"""
    __tablename__ = "adflow_tags"

    id: str = Field(primary_key=True, index=True)
    name: str = Field(nullable=False)                    # 显示名（创意脚本/分镜...）
    phase: str = Field(nullable=False, index=True)       # creative/preproduction/production/postproduction/custom
    color: Optional[str] = Field(default=None)           # 主色 #FBBF24
    icon: Optional[str] = Field(default=None)            # emoji 或 lucide 图标名
    sort: int = Field(default=0)
    is_system: bool = Field(default=False)               # 系统默认标签为 true，前端只读不可删
    is_active: bool = Field(default=True)
    # 标签归属的项目类型：与 AdFlowProject.project_type 同维度
    # 'live-action' / 'cg' / 'common'（跨类型通用，所有项目可见）
    project_type: str = Field(default="live-action", index=True)

    # 标签归属的「组」code：同 code 即同组，组名直接显示该 code（英文命名）
    # 对标 flow 任务的 code 容器分类；公共空间共享，可空（旧数据/未分组为 NULL）
    code: Optional[str] = Field(default=None, index=True)

    # 迁移钩子：迁移到 forge PipelineStep 后填入对应 id
    pipeline_step_id: Optional[str] = Field(default=None)

    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class AdFlowTask(SQLModel, table=True):
    """AdFlow 任务条目表（对标未来的 forge WorkUnit + TimeSpan + WorkTimeLink）"""
    __tablename__ = "adflow_tasks"

    id: str = Field(primary_key=True, index=True)
    project_id: str = Field(foreign_key="adflow_projects.id", nullable=False, index=True)
    tag_id: str = Field(foreign_key="adflow_tags.id", nullable=False, index=True)

    # 排期（字段名对齐 forge time_spans）
    start_at: datetime = Field(nullable=False, index=True)
    end_at: datetime = Field(nullable=False, index=True)

    # owner 双轨：先用字符串姓名，后期补 forge User 关联
    owner_name: Optional[str] = Field(default=None)      # 老板填的"李娜"等
    owner_user_id: Optional[str] = Field(default=None, foreign_key="users.id")

    row_order: int = Field(default=0)                    # 对标 timeline_layout_prefs.row_index
    # 行分组键：同 row_group_id 的 task 渲染在同一甘特行，NULL = 独占一行（旧数据兼容）
    row_group_id: Optional[str] = Field(default=None, index=True)
    note: Optional[str] = Field(default=None)

    # 迁移钩子：迁移到 forge WorkUnit 后填入对应 id
    forge_work_unit_id: Optional[str] = Field(default=None, index=True)

    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class AdFlowMarker(SQLModel, table=True):
    """AdFlow 日期标记表（项目里程碑 / 客户会议 / 交付截止 等事件）

    职责：与 task（工作单元）正交的"事件"维度，渲染在甘特表头上方
    场景：里程碑提醒、关键日期高亮、跨任务的项目级事件
    可替换性：未来对接 forge 主表 milestones 时，通过 forge_milestone_id 钩子定位回填
    """
    __tablename__ = "adflow_markers"

    id: str = Field(primary_key=True, index=True)
    project_id: str = Field(foreign_key="adflow_projects.id", nullable=False, index=True)

    marker_date: datetime = Field(nullable=False, index=True)  # 单日事件（与 task 的 start_at/end_at 区分）
    label: str = Field(nullable=False)                          # "提案会议" / "客户审片" / "终交付"
    color: Optional[str] = Field(default=None)                  # 自定义色，未填走默认色板
    icon: Optional[str] = Field(default=None)                   # emoji 或 lucide 图标名
    kind: Optional[str] = Field(default=None)                   # 可选枚举：'milestone' / 'meeting' / 'deadline' / 'custom'
    note: Optional[str] = Field(default=None)                   # 备注
    sort: int = Field(default=0)                                # 同日多 marker 排序

    # 迁移钩子：迁移到 forge 主表 milestones 后填入对应 id
    forge_milestone_id: Optional[str] = Field(default=None, index=True)

    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class AdFlowUserLink(SQLModel, table=True):
    """老板填的姓名字符串 → forge User 映射表（阶段 ② 启用，先建空表）"""
    __tablename__ = "adflow_user_link"

    id: str = Field(primary_key=True, index=True)
    name_text: str = Field(nullable=False, unique=True, index=True)   # 老板填的姓名"李娜"
    forge_user_id: str = Field(foreign_key="users.id", nullable=False)
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )
