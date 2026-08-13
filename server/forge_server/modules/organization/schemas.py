# Forge Organization Module - Schemas
# 组织人员相关的 Pydantic schemas

from sqlmodel import SQLModel
from typing import Optional, List
from datetime import datetime
from pydantic import field_serializer

from forge_server.modules.storage import resolve_avatar_url


# =============================================================================
# User Schemas
# =============================================================================

class UserBase(SQLModel):
    """用户基类数据"""
    username: Optional[str] = None   # 登录用户名（唯一，用于登录）
    name: str
    nickname: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    avatar: Optional[str] = None
    # v2 起改 nullable：自助注册时不填，审批阶段补齐；列表序列化必须容忍 None，否则 pending 用户会让整页 500
    department_id: Optional[str] = None  # FK to department_categories
    level_id: Optional[str] = None       # FK to career_level_categories
    is_active: bool = True          # 账号激活状态 (默认激活)
    type_id: str                    # 必填 (FK to basic_categories.USER_TYPE)


class UserCreate(UserBase):
    """创建新用户请求模型"""
    id: str
    password: Optional[str] = None   # 明文密码，创建时会被哈希存储（不返回）


class UserUpdate(SQLModel):
    """更新用户信息请求模型"""
    username: Optional[str] = None
    password: Optional[str] = None   # 明文密码，更新时会被哈希存储（不返回）
    name: Optional[str] = None
    nickname: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    avatar: Optional[str] = None
    department_id: Optional[str] = None
    level_id: Optional[str] = None
    is_active: Optional[bool] = None
    type_id: Optional[str] = None


class UserResponse(UserBase):
    """用户 响应模型"""
    id: str
    role_id: Optional[str] = None   # 当前 active 角色 (按 user_role_assignments 取最新 1 条; null=未挂角色)
    is_pending_approval: bool = False  # 暴露给前端做二次过滤防御
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    # 输出时把 avatar 裸 key 解析成 /uploads/... URL (存储值不变)
    @field_serializer("avatar")
    def _serialize_avatar(self, value: Optional[str]) -> Optional[str]:
        return resolve_avatar_url(value)


class SetUserRolePayload(SQLModel):
    """全量替换某用户角色 (单角色语义; 多角色场景请创建自定义角色)"""
    role_id: Optional[str] = None    # null = 清空该用户所有角色绑定


# =============================================================================
# UserRate Schemas
# =============================================================================

class UserRateBase(SQLModel):
    """用户单价/费率 基础模型"""
    user_id: str
    rate: float = 0
    currency: str = "CNY"
    rate_unit: str = "DAY"
    effective_from: str
    effective_to: Optional[str] = None
    note: Optional[str] = None
    is_active: bool = True


class UserRateCreate(UserRateBase):
    """新增费率记录"""
    id: str


class UserRateUpdate(SQLModel):
    """修改费率记录"""
    rate: Optional[float] = None
    currency: Optional[str] = None
    rate_unit: Optional[str] = None
    effective_from: Optional[str] = None
    effective_to: Optional[str] = None
    note: Optional[str] = None
    is_active: Optional[bool] = None


class UserRateResponse(UserRateBase):
    """费率记录 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# Vendor Schemas
# =============================================================================

class VendorBase(SQLModel):
    """供应商/外包商 基础模型"""
    name: str
    nickname: Optional[str] = None
    vendor_type_id: str  # 必填：供应商分类 ID (FK to basic_categories)
    is_active: bool = True
    categories: Optional[List[str]] = []
    note: Optional[str] = None
    avatar: Optional[str] = None


class VendorCreate(VendorBase):
    """创建供应商"""
    id: str


class VendorUpdate(SQLModel):
    """更新供应商"""
    name: Optional[str] = None
    nickname: Optional[str] = None
    vendor_type_id: Optional[str] = None
    is_active: Optional[bool] = None
    categories: Optional[List[str]] = None
    note: Optional[str] = None
    avatar: Optional[str] = None


class VendorResponse(VendorBase):
    """供应商 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    # 输出时把 avatar 裸 key 解析成 /uploads/... URL (存储值不变)
    @field_serializer("avatar")
    def _serialize_avatar(self, value: Optional[str]) -> Optional[str]:
        return resolve_avatar_url(value)


# =============================================================================
# OutsourceCategory Schemas
# =============================================================================

class OutsourceCategoryBase(SQLModel):
    """外包业务分类 基础模型"""
    name: str
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    code: str
    parent_id: Optional[str] = None
    is_group: bool = False
    materialized_path: str
    depth: int
    sort: int = 0
    color: Optional[str] = None
    note: Optional[str] = None
    is_active: bool = True
    is_system: bool = False


class OutsourceCategoryCreate(OutsourceCategoryBase):
    """创建外包业务分类（materialized_path / depth 由后端基于 parent_id 自动计算，前端无需传递）"""
    id: str
    materialized_path: Optional[str] = None  # 后端基于父级路径自动拼接
    depth: Optional[int] = None              # 后端基于路径层级自动推导


class OutsourceCategoryUpdate(SQLModel):
    """更新外包业务分类"""
    name: Optional[str] = None
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    code: Optional[str] = None
    parent_id: Optional[str] = None
    is_group: Optional[bool] = None
    materialized_path: Optional[str] = None
    depth: Optional[int] = None
    sort: Optional[int] = None
    color: Optional[str] = None
    note: Optional[str] = None
    is_active: Optional[bool] = None
    is_system: Optional[bool] = None


class OutsourceCategoryResponse(OutsourceCategoryBase):
    """外包业务分类 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
