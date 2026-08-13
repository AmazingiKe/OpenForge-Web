# Forge Asset Module - Models
# 3 张表：资产条目 / 语义标签（组→标签 两级）/ 资产标签关联
# 职责：ForgeAsset 资产库持久化，物理隔离 Kidoo 只读模块与 flow 主表
# 场景：NAS 扫描入库、资产网格浏览、标签筛选
# 可替换性：pipeline_step 现存环节缩写字符串，后续对齐 pipeline_steps 树时通过 pipeline_step_id 钩子回填

from datetime import datetime
from typing import Optional

from sqlalchemy import UniqueConstraint, func
from sqlmodel import Field, SQLModel


class AssetItem(SQLModel, table=True):
    """资产条目（一条记录 = 旧项目一个有文件的 _latest 成品目录）"""
    __tablename__ = "asset_items"
    __table_args__ = (
        # 扫描幂等锚点：同一项目同一资产同一环节细分只有一条记录，重扫走更新
        UniqueConstraint(
            "project_code", "category", "name", "pipeline_step", "step_detail",
            name="uq_asset_items_identity",
        ),
    )

    id: str = Field(primary_key=True, index=True)
    name: str = Field(nullable=False, index=True)          # 资产名（= 资产目录名，如 npcfD）
    category: str = Field(nullable=False, index=True)      # 大类（chr/env/prp，受控词表见 constants）
    pipeline_step: str = Field(nullable=False)             # 环节缩写（ldv/rig/mod）
    step_detail: str = Field(nullable=False)               # 环节细分（如 hi）
    project_code: str = Field(nullable=False, index=True)  # 来源项目号（= NAS 根目录名）
    version: Optional[str] = Field(default=None)           # 最新发布版本（info.txt，如 v001）
    published_at: Optional[str] = Field(default=None)      # 最新发布时间（info.txt 原文）
    latest_dir: str = Field(nullable=False)                # 成品目录完整 NAS 路径（复制导入用）
    thumbnail_key: Optional[str] = Field(default=None)     # 缩略图 storage key（无预览为 None）
    formats: Optional[str] = Field(default=None)           # 成品格式，逗号连接（ma,tex）
    source: str = Field(default="scan")                    # 入库来源（scan / publish）

    # 预埋钩子：对齐 pipeline_steps 树后填入对应 PipelineStep.id
    pipeline_step_id: Optional[str] = Field(default=None, index=True)

    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class AssetProject(SQLModel, table=True):
    """来源项目登记表（扫描时自动 upsert；展示名可人工改，重扫不覆盖）"""
    __tablename__ = "asset_projects"

    id: str = Field(primary_key=True, index=True)
    code: str = Field(nullable=False, unique=True, index=True)  # 项目号（= NAS 项目目录名）
    name: str = Field(nullable=False)                           # 展示名（初始 = code，可改中文名）
    root_path: str = Field(nullable=False)                      # 项目根完整路径
    last_scanned_at: Optional[datetime] = Field(default=None)   # 最近一次扫描时间
    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )


class AssetScanRoot(SQLModel, table=True):
    """扫描根路径配置（多条并存；一条可以是项目根，也可以是包含多个项目的父目录）"""
    __tablename__ = "asset_scan_roots"

    id: str = Field(primary_key=True, index=True)
    path: str = Field(nullable=False, unique=True)          # NAS 路径（如 P:\lnpv2604 或 P:\archive_2026）
    is_active: bool = Field(default=True)                   # 停用后扫描跳过，不删配置
    note: Optional[str] = Field(default=None)               # 备注（这是哪批项目）
    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )


class AssetTag(SQLModel, table=True):
    """资产语义标签（组 → 标签 两级，禁止更深；组是 is_group=True 的父节点）"""
    __tablename__ = "asset_tags"

    id: str = Field(primary_key=True, index=True)
    parent_id: Optional[str] = Field(default=None, foreign_key="asset_tags.id", index=True)
    name: str = Field(nullable=False)                      # 显示名（中文）：石材 / 中世纪
    name_en: Optional[str] = Field(default=None)
    is_group: bool = Field(default=False)                  # True=分组节点，只能作父级
    is_active: bool = Field(default=True)                  # 软停用，不做物理删除
    color: Optional[str] = Field(default=None)             # UI 标识色
    icon: Optional[str] = Field(default=None)              # lucide 图标名（组节点用）
    sort: int = Field(default=0)


class AssetTagLink(SQLModel, table=True):
    """资产 ↔ 标签 多对多关联"""
    __tablename__ = "asset_tag_links"

    asset_id: str = Field(primary_key=True, foreign_key="asset_items.id")
    tag_id: str = Field(primary_key=True, foreign_key="asset_tags.id")
