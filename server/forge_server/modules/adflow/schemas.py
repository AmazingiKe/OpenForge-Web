# Forge AdFlow Module - Schemas
# Pydantic DTO（Create / Update / Read）
# 职责：HTTP 接口的入参/出参契约
# 场景：router 层使用，与 models.py 解耦
# 可替换性：迁移到 forge 主表后，DTO 字段保留可继续复用

from datetime import datetime
from typing import List, Optional

from sqlmodel import SQLModel


# =============================================================================
# Tag 标签
# =============================================================================

class AdFlowTagBase(SQLModel):
    """标签基础字段"""
    name: str
    phase: str                                # creative/preproduction/production/postproduction/custom
    color: Optional[str] = None
    icon: Optional[str] = None
    sort: int = 0
    is_system: bool = False
    is_active: bool = True
    # 标签归属的项目类型：'live-action' / 'cg' / 'common'（跨类型通用）
    # 默认 live-action 与老数据兼容；自定义标签前端会显式传 'common'
    project_type: str = "live-action"
    # 标签归属的「组」code：同 code 即同组（英文命名），可空
    code: Optional[str] = None


class AdFlowTagCreate(AdFlowTagBase):
    """创建标签请求"""
    id: Optional[str] = None                  # 不传则后端 uuid 生成


class AdFlowTagUpdate(SQLModel):
    """更新标签请求（全可选）"""
    name: Optional[str] = None
    phase: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    sort: Optional[int] = None
    is_active: Optional[bool] = None
    project_type: Optional[str] = None
    code: Optional[str] = None


class AdFlowGroupRename(SQLModel):
    """重命名自定义分组请求：把 old_code 组下所有标签的 code 改为 new_code"""
    old_code: str
    new_code: str


class AdFlowTagResponse(AdFlowTagBase):
    """标签响应"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# Task 任务
# =============================================================================

class AdFlowTaskBase(SQLModel):
    """任务基础字段"""
    tag_id: str
    start_at: datetime
    end_at: datetime
    owner_name: Optional[str] = None
    owner_user_id: Optional[str] = None
    row_order: int = 0
    row_group_id: Optional[str] = None
    note: Optional[str] = None
    is_active: bool = True


class AdFlowTaskCreate(AdFlowTaskBase):
    """创建任务请求"""
    id: Optional[str] = None


class AdFlowTaskUpdate(SQLModel):
    """更新任务请求（全可选；批量更新时附带 id）"""
    id: Optional[str] = None                  # 仅批量端点使用，单条端点忽略
    tag_id: Optional[str] = None
    start_at: Optional[datetime] = None
    end_at: Optional[datetime] = None
    owner_name: Optional[str] = None
    owner_user_id: Optional[str] = None
    row_order: Optional[int] = None
    row_group_id: Optional[str] = None
    note: Optional[str] = None
    is_active: Optional[bool] = None


class AdFlowTaskResponse(AdFlowTaskBase):
    """任务响应"""
    id: str
    project_id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# Project 项目
# =============================================================================

class AdFlowProjectBase(SQLModel):
    """项目基础字段"""
    name: str
    client: Optional[str] = None
    code: Optional[str] = None
    start_date: datetime
    end_date: datetime
    is_active: bool = True
    # 项目类型字面值（live-action / cg / ...）与色板 key（gray / blue / ...）
    # 默认值与老板 HTML 一致，避免老数据缺字段时前端渲染异常
    project_type: str = "live-action"
    project_type_id: Optional[str] = None      # 预埋：未来对接 forge 字典 ID
    color_theme: str = "gray"


class AdFlowProjectCreate(AdFlowProjectBase):
    """创建项目请求"""
    id: Optional[str] = None
    owner_user_id: Optional[str] = None       # 不传则取当前登录用户


class AdFlowProjectUpdate(SQLModel):
    """更新项目请求"""
    name: Optional[str] = None
    client: Optional[str] = None
    code: Optional[str] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    is_active: Optional[bool] = None
    project_type: Optional[str] = None
    project_type_id: Optional[str] = None
    color_theme: Optional[str] = None


class AdFlowProjectResponse(AdFlowProjectBase):
    """项目响应（不含 tasks）"""
    id: str
    owner_user_id: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class AdFlowProjectDetailResponse(AdFlowProjectResponse):
    """项目详情响应（含 tasks + markers 列表）"""
    tasks: List[AdFlowTaskResponse] = []
    markers: List["AdFlowMarkerResponse"] = []


# =============================================================================
# Marker 日期标记
# =============================================================================

class AdFlowMarkerBase(SQLModel):
    """标记基础字段"""
    marker_date: datetime
    label: str
    color: Optional[str] = None
    icon: Optional[str] = None
    kind: Optional[str] = None                    # 'milestone' / 'meeting' / 'deadline' / 'custom'
    note: Optional[str] = None
    sort: int = 0
    is_active: bool = True


class AdFlowMarkerCreate(AdFlowMarkerBase):
    """创建标记请求"""
    id: Optional[str] = None


class AdFlowMarkerUpdate(SQLModel):
    """更新标记请求（全可选；批量更新时附带 id）"""
    id: Optional[str] = None
    marker_date: Optional[datetime] = None
    label: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    kind: Optional[str] = None
    note: Optional[str] = None
    sort: Optional[int] = None
    is_active: Optional[bool] = None


class AdFlowMarkerResponse(AdFlowMarkerBase):
    """标记响应"""
    id: str
    project_id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# 解决 forward ref（详情响应里引用了 marker 响应类型）
AdFlowProjectDetailResponse.model_rebuild()
