# Forge Organization Module - Models
# 组织人员相关模型

from sqlmodel import SQLModel, Field, ARRAY, String, Text
from sqlalchemy import Column, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from datetime import datetime
from typing import Optional, List


class User(SQLModel, table=True):
    """
    系统用户信息主体表

    职责：身份本体，不存凭证、不存终端、不存会话（参见 docs §2.1）
    场景：所有引用 user 的地方
    可替换性：用户 ↔ 角色映射走 user_role_assignments 表，不在本表落字段
    """
    __tablename__ = "users"

    id: str = Field(primary_key=True, index=True)
    name: str = Field(nullable=False)                       # 真实姓名
    nickname: Optional[str] = Field(nullable=True)          # 昵称/艺名
    email: Optional[str] = Field(nullable=True, index=True)
    phone: Optional[str] = Field(nullable=True)
    avatar: Optional[str] = Field(nullable=True)            # 头像地址
    # v2 改 nullable：注册时不填，审批补
    department_id: Optional[str] = Field(default=None, nullable=True)
    level_id: Optional[str] = Field(default=None, nullable=True)
    is_active: bool = Field(default=True)                   # true=可登录；false=归档/休眠/封停
    is_pending_approval: bool = Field(default=False)        # v2 新增：自助注册待审批
    last_seen_at: Optional[datetime] = Field(default=None)  # v2 新增：长期休眠 lazy 触发依据
    # 用户类型 ID (FK to basic_categories.USER_TYPE)
    type_id: str = Field(default="", nullable=False)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now(), "onupdate": func.now()})


class UserRate(SQLModel, table=True):
    """用户费率/成本价 历史记录表"""
    __tablename__ = "user_rates"

    id: str = Field(primary_key=True, index=True)
    user_id: str = Field(foreign_key="users.id", nullable=False)  # 关联用户
    rate: float = Field(default=0)                                # 单价
    currency: str = Field(default="CNY")                          # 币种
    # 单位 (DAY/HOUR)
    rate_unit: str = Field(default="DAY")
    effective_from: str = Field(nullable=False)                   # 生效起始日期
    effective_to: Optional[str] = Field(
        nullable=True)            # 截止日期 (null 表示当前有效)
    note: Optional[str] = Field(nullable=True)
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now(), "onupdate": func.now()})


class Vendor(SQLModel, table=True):
    """外部合作伙伴/外包方供应商表"""
    __tablename__ = "vendors"

    id: str = Field(primary_key=True, index=True)
    name: str = Field(nullable=False)                # 公司名称
    nickname: Optional[str] = Field(nullable=True)
    # 供应商分类 (FK to basic_categories)
    vendor_type_id: str = Field(nullable=False)
    is_active: bool = Field(default=True)
    # 供应商擅长的业务领域列表 (PostgreSQL ARRAY 存储)
    categories: Optional[List[str]] = Field(
        sa_column=Column(ARRAY(String)), default_factory=list)
    note: Optional[str] = Field(sa_column=Column(Text, nullable=True))
    avatar: Optional[str] = Field(nullable=True)     # 供应商 Logo
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now(), "onupdate": func.now()})


class UserPreference(SQLModel, table=True):
    """
    用户个人偏好表

    职责：按 (user_id, key) 存储任意个人 UI 偏好，机制层不解释 value 语义
    场景：timeline 部门显隐、及未来任何模块的个人化设置
    可替换性：key 点分命名空间隔离，新增偏好只加 key 不动表结构
    Key 注册表：docs/backend/organization/user-preference-keys.md
    """
    __tablename__ = "user_preferences"
    __table_args__ = (UniqueConstraint("user_id", "key", name="uq_user_pref_user_key"),)

    id: str = Field(primary_key=True, index=True)
    user_id: str = Field(foreign_key="users.id", nullable=False, index=True)  # 归属用户
    key: str = Field(nullable=False, index=True)                              # 点分命名空间，见 pref_keys.py
    value: dict = Field(sa_column=Column(JSONB, nullable=False))              # 偏好内容，策略层定义结构
    version: int = Field(default=1)                                           # 乐观锁
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now(), "onupdate": func.now()})


class OutsourceCategory(SQLModel, table=True):
    """外包业务分类表 - 用于定义外包任务的业务类型（如建模、动画、特效等）"""
    __tablename__ = "outsource_categories"

    id: str = Field(primary_key=True, index=True)
    parent_id: Optional[str] = Field(
        nullable=True, foreign_key="outsource_categories.id")
    is_group: bool = Field(default=False)            # 是否为分组节点
    # 业务编码（如 MODELING, ANIMATION）
    code: str = Field(nullable=False, unique=True)
    name: str = Field(nullable=False)                # 业务名称
    name_en: Optional[str] = Field(nullable=True)    # 英文名称
    short_name: Optional[str] = Field(nullable=True)  # 简称
    materialized_path: str = Field(nullable=False)   # 树形路径（如 "1.2.3"）
    depth: int = Field(nullable=False)               # 层级深度
    sort: int = Field(default=0)                     # 排序权重
    color: Optional[str] = Field(nullable=True)      # UI 颜色标识
    note: Optional[str] = Field(nullable=True)       # 备注说明
    is_active: bool = Field(default=True)
    is_system: bool = Field(default=False)           # 是否系统内置
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now(), "onupdate": func.now()})
