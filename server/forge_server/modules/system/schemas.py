# Forge System Module - Schemas
# 系统配置相关的 Pydantic schemas

from sqlmodel import SQLModel
from typing import Optional
from datetime import datetime


# =============================================================================
# BasicCategory Schemas
# =============================================================================

class BasicCategoryBase(SQLModel):
    """通用分类字典 基础模型"""
    domain: str
    code: Optional[str] = None
    name: str
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    note: Optional[str] = None
    sort: int = 0
    is_active: bool = True
    color: Optional[str] = None


class BasicCategoryCreate(BasicCategoryBase):
    """创建通用分类"""
    id: str


class BasicCategoryUpdate(SQLModel):
    """更新通用分类"""
    domain: Optional[str] = None
    code: Optional[str] = None
    name: Optional[str] = None
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    note: Optional[str] = None
    sort: Optional[int] = None
    is_active: Optional[bool] = None
    color: Optional[str] = None


class BasicCategoryResponse(BasicCategoryBase):
    """通用分类 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# RoleAuthority Schemas
# =============================================================================

class RoleAuthorityBase(SQLModel):
    """权限角色 基础模型"""
    code: Optional[str] = None
    name: str
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    note: Optional[str] = None
    sort: int = 0
    is_active: bool = True
    is_system: bool = False


class RoleAuthorityCreate(RoleAuthorityBase):
    """创建权限角色"""
    id: str


class RoleAuthorityUpdate(SQLModel):
    """
    更新权限角色

    刻意不含 code / is_system: code 是 seed/constants 的寻址锚点 (创建后不可变),
    is_system 只能由 seed 设置, 二者一旦开放更新会破坏内置角色锁定语义
    """
    name: Optional[str] = None
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    note: Optional[str] = None
    sort: Optional[int] = None
    is_active: Optional[bool] = None


class RoleAuthorityResponse(RoleAuthorityBase):
    """权限角色 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# CareerLevelCategory Schemas
# =============================================================================

class CareerLevelCategoryBase(SQLModel):
    """职级等级 基础模型"""
    code: Optional[str] = None
    name: str
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    note: Optional[str] = None
    sort: int = 0
    is_active: bool = True
    color: Optional[str] = None


class CareerLevelCategoryCreate(CareerLevelCategoryBase):
    """创建职级"""
    id: str


class CareerLevelCategoryUpdate(SQLModel):
    """更新职级"""
    code: Optional[str] = None
    name: Optional[str] = None
    name_en: Optional[str] = None
    short_name: Optional[str] = None
    note: Optional[str] = None
    sort: Optional[int] = None
    is_active: Optional[bool] = None
    color: Optional[str] = None


class CareerLevelCategoryResponse(CareerLevelCategoryBase):
    """职级 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# =============================================================================
# DepartmentCategory Schemas
# =============================================================================

class DepartmentCategoryBase(SQLModel):
    """部门架构 基础模型"""
    parent_id: Optional[str] = None
    is_group: bool = False
    code: str
    name_cn: str
    name_en: str
    short_en: Optional[str] = None
    pinyin: Optional[str] = None
    color: Optional[str] = None
    sort: int = 0
    is_active: bool = True


class DepartmentCategoryCreate(DepartmentCategoryBase):
    """创建部门"""
    id: str


class DepartmentCategoryUpdate(SQLModel):
    """更新部门"""
    parent_id: Optional[str] = None
    is_group: Optional[bool] = None
    code: Optional[str] = None
    name_cn: Optional[str] = None
    name_en: Optional[str] = None
    short_en: Optional[str] = None
    pinyin: Optional[str] = None
    color: Optional[str] = None
    sort: Optional[int] = None
    is_active: Optional[bool] = None


class DepartmentCategoryResponse(DepartmentCategoryBase):
    """部门 响应模型"""
    id: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
