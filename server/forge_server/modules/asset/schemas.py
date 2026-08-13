# Forge Asset Module - Schemas
# 职责：资产库 API 的请求/响应契约
# 场景：api/v1/asset/{library,tags,scan}.py

from typing import List, Optional

from pydantic import BaseModel

from forge_server.modules.asset.constants import SCAN_DEFAULT_BUDGET_SEC


# ==================== 资产 ====================


class AssetItemResponse(BaseModel):
    id: str
    name: str
    category: str
    pipeline_step: str
    step_detail: str
    project_code: str
    version: Optional[str]
    published_at: Optional[str]
    latest_dir: str
    thumbnail: Optional[str]        # storage URL（由 thumbnail_key 映射，无预览为 None）
    formats: List[str]
    source: str
    tag_ids: List[str]


class AssetTagsSetRequest(BaseModel):
    """整体替换某资产的标签集合"""
    tag_ids: List[str]


class AssetProjectResponse(BaseModel):
    id: str
    code: str
    name: str
    root_path: str
    last_scanned_at: Optional[str]
    asset_count: int


class AssetProjectUpdate(BaseModel):
    name: str                       # 只开放改展示名；code/path 由扫描维护


# ==================== 标签 ====================


class AssetTagCreate(BaseModel):
    parent_id: Optional[str] = None
    name: str
    name_en: Optional[str] = None
    is_group: bool = False
    color: Optional[str] = None
    icon: Optional[str] = None
    sort: int = 0


class AssetTagUpdate(BaseModel):
    parent_id: Optional[str] = None
    name: Optional[str] = None
    name_en: Optional[str] = None
    is_active: Optional[bool] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    sort: Optional[int] = None


class AssetTagResponse(BaseModel):
    id: str
    parent_id: Optional[str]
    name: str
    name_en: Optional[str]
    is_group: bool
    is_active: bool
    color: Optional[str]
    icon: Optional[str]
    sort: int


# ==================== 扫描 ====================


class AssetScanRequest(BaseModel):
    root_path: Optional[str] = None                 # 指定单条根路径做一次性扫描；缺省 = 扫全部启用中的配置根
    budget_sec: int = SCAN_DEFAULT_BUDGET_SEC       # 总时间预算（多项目共享），超时停止并标 partial


class AssetScanProjectSummary(BaseModel):
    project_code: str
    created: int
    updated: int
    skipped: int
    partial: bool
    elapsed_sec: float
    errors: List[str]


class AssetScanResponse(BaseModel):
    projects: List[AssetScanProjectSummary]         # 每个被识别的项目一条摘要


# ==================== 扫描根配置 ====================


class AssetScanRootCreate(BaseModel):
    path: str                                       # 项目根或含多个项目的父目录
    note: Optional[str] = None


class AssetScanRootUpdate(BaseModel):
    path: Optional[str] = None
    is_active: Optional[bool] = None
    note: Optional[str] = None


class AssetScanRootResponse(BaseModel):
    id: str
    path: str
    is_active: bool
    note: Optional[str]
