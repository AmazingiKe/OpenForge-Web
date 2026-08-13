# 企业微信模块 - 数据模型
# 包含 Token 管理和调休记录模型

from sqlmodel import SQLModel, Field, Column, String, Text
from sqlalchemy import func, Enum as SQLEnum, UniqueConstraint, Index
from sqlalchemy.dialects.postgresql import JSONB
from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import validator
import enum


class TokenStatus(str, enum.Enum):
    """Token状态枚举（状态机）"""
    ACTIVE = "ACTIVE"           # 活跃可用
    EXPIRING = "EXPIRING"       # 即将过期（触发预刷新）
    EXPIRED = "EXPIRED"         # 已过期
    REFRESHING = "REFRESHING"   # 刷新中
    FAILED = "FAILED"           # 刷新失败


class IdentityProvider(str, enum.Enum):
    """外部身份提供方"""
    WECOM = "wecom"
    FEISHU = "feishu"


class LinkStatus(str, enum.Enum):
    """身份关联状态"""
    ACTIVE = "active"
    UNLINKED = "unlinked"


class WeComToken(SQLModel, table=True):
    """企业微信Access Token管理表"""
    __tablename__ = "wecom_tokens"

    id: str = Field(primary_key=True, index=True)
    access_token: str = Field(nullable=False)

    # 状态机字段
    status: TokenStatus = Field(
        sa_column=Column(SQLEnum(TokenStatus), nullable=False),
        default=TokenStatus.ACTIVE
    )

    # 时间戳
    expires_at: datetime = Field(nullable=False)      # 过期时间
    refreshed_at: Optional[datetime] = Field(nullable=True)  # 上次刷新时间

    # 统计字段
    refresh_count: int = Field(default=0)             # 刷新次数
    error_count: int = Field(default=0)               # 错误次数
    last_error: Optional[str] = Field(nullable=True)  # 最后错误信息

    # 元数据
    corp_id: str = Field(nullable=False, index=True)  # 企业ID
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class WeComDepartment(SQLModel, table=True):
    """企业微信部门原始数据表"""
    __tablename__ = "wecom_department"

    id: int = Field(primary_key=True)
    name: str = Field(nullable=False, max_length=128)
    # 根节点在外部平台可能为 0，写入前应清洗为 None。
    parentid: Optional[int] = Field(default=None, foreign_key="wecom_department.id")
    order: int = Field(default=0)
    department_leader: List[str] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default="[]")
    )
    data_hash: str = Field(default="", max_length=64)
    last_synced_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )

    def __init__(self, **data):
        if data.get("parentid") in (0, "0", ""):
            data["parentid"] = None
        super().__init__(**data)

    @validator("parentid", pre=True)
    def normalize_root_parentid(cls, value):
        """企业微信根部门可能传 0，统一转成 NULL 以满足自引用外键。"""
        if value in (0, "0", ""):
            return None
        return value


class WeComUser(SQLModel, table=True):
    """企业微信成员原始数据表"""
    __tablename__ = "wecom_user"

    id: Optional[int] = Field(default=None, primary_key=True)
    userid: str = Field(nullable=False, max_length=64, index=True, unique=True)
    name: str = Field(nullable=False, max_length=128, index=True)
    department: List[int] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default="[]")
    )
    position: Optional[str] = Field(default="", max_length=128)
    status: int = Field(default=1)
    isleader: int = Field(default=0)
    extattr: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default="{}")
    )
    english_name: Optional[str] = Field(default="", max_length=128)
    telephone: Optional[str] = Field(default="", max_length=32)
    enable: int = Field(default=1)
    hide_mobile: int = Field(default=0)
    order: List[int] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default="[]")
    )
    external_profile: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default="{}")
    )
    main_department: Optional[int] = Field(default=None)
    alias: Optional[str] = Field(default="", max_length=128)
    is_leader_in_dept: List[int] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default="[]")
    )
    direct_leader: List[str] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default="[]")
    )
    data_hash: str = Field(default="", max_length=64)
    last_synced_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class ExternalIdentityLink(SQLModel, table=True):
    """内部用户与外部平台身份映射表"""
    __tablename__ = "external_identity_link"
    __table_args__ = (
        UniqueConstraint(
            "provider", "provider_tenant_id", "external_user_id",
            name="uq_external_identity_link_external_identity"
        ),
        UniqueConstraint(
            "internal_user_id", "provider", "provider_tenant_id",
            name="uq_external_identity_link_internal_provider_tenant"
        ),
        Index(
            "idx_external_identity_link_provider_tenant",
            "provider", "provider_tenant_id"
        ),
    )

    id: str = Field(
        sa_column=Column(String(64), primary_key=True, nullable=False)
    )
    internal_user_id: str = Field(
        sa_column=Column(String(64), nullable=False, index=True)
    )
    provider: IdentityProvider = Field(
        sa_column=Column(SQLEnum(IdentityProvider), nullable=False),
        default=IdentityProvider.WECOM
    )
    provider_tenant_id: str = Field(
        sa_column=Column(String(128), nullable=False)
    )
    external_user_id: str = Field(
        sa_column=Column(String(128), nullable=False)
    )
    status: LinkStatus = Field(
        sa_column=Column(SQLEnum(LinkStatus), nullable=False),
        default=LinkStatus.ACTIVE
    )
    linked_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    unlinked_at: Optional[datetime] = Field(default=None)
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )
