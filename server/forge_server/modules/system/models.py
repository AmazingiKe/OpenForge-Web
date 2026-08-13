# Forge System Module - Models
# 系统配置相关模型

from sqlmodel import SQLModel, Field
from sqlalchemy import Column, func
from sqlalchemy.dialects.postgresql import JSONB
from datetime import datetime
from typing import Optional


class BasicCategory(SQLModel, table=True):
    """统一分类字典表 (用于管理各种状态、类型等通用维度)"""
    __tablename__ = "basic_categories"

    id: str = Field(primary_key=True, index=True)
    domain: str = Field(nullable=False, index=True)  # 业务域 (如: TASK_STATUS, USER_TYPE)
    code: Optional[str] = Field(nullable=True)       # 业务硬编码标识 (例: STATUS_PENDING)
    name: str = Field(nullable=False)                # UI 显示名称
    name_en: Optional[str] = Field(nullable=True)    # 英文名称
    short_name: Optional[str] = Field(nullable=True) # 简称
    note: Optional[str] = Field(nullable=True)       # 详细备注信息
    sort: int = Field(default=0)                     # 排序权重 (数值越小越靠前)
    is_active: bool = Field(default=True)            # 是否启用状态
    color: Optional[str] = Field(nullable=True)      # 关联的 UI 颜色代码
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class RoleAuthority(SQLModel, table=True):
    """权限角色与操作授权定义表"""
    __tablename__ = "role_authorities"

    id: str = Field(primary_key=True, index=True)
    code: Optional[str] = Field(nullable=True)       # 权限编码标识
    name: str = Field(nullable=False)                # 角色名称
    name_en: Optional[str] = Field(nullable=True)    # 英文名称
    short_name: Optional[str] = Field(nullable=True) # 简称
    note: Optional[str] = Field(nullable=True)       # 描述
    sort: int = Field(default=0)                     # 排序
    is_active: bool = Field(default=True)            # 是否启用
    is_system: bool = Field(default=False)           # 是否为系统固定角色 (不可删除)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class CareerLevelCategory(SQLModel, table=True):
    """职级/职称分类表 (如: 初级、资深、专家)"""
    __tablename__ = "career_level_categories"

    id: str = Field(primary_key=True, index=True)
    code: Optional[str] = Field(nullable=True)
    name: str = Field(nullable=False)
    name_en: Optional[str] = Field(nullable=True)    # 英文名称
    short_name: Optional[str] = Field(nullable=True) # 简称
    note: Optional[str] = Field(nullable=True)
    sort: int = Field(default=0)
    is_active: bool = Field(default=True)
    color: Optional[str] = Field(nullable=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


class DepartmentCategory(SQLModel, table=True):
    """部门组织架构定义表"""
    __tablename__ = "department_categories"

    id: str = Field(primary_key=True, index=True)
    parent_id: Optional[str] = Field(nullable=True)  # 上级部门 ID (实现树形结构)
    is_group: bool = Field(default=False)            # 是否为分组节点
    code: str = Field(nullable=False, unique=True)   # 部门唯一编码
    name_cn: str = Field(nullable=False)             # 部门中文名称
    name_en: str = Field(nullable=False)             # 部门英文全称
    short_en: Optional[str] = Field(nullable=True)   # 英文简称
    pinyin: Optional[str] = Field(nullable=True)     # 拼音检索
    color: Optional[str] = Field(nullable=True)      # 部门主题色
    sort: int = Field(default=0)                     # 排序
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()})


# ============================================================
# 权限系统 v2（RBAC + Scope 预留）
# 详见 docs/backend/auth/specs/认证授权重设计_v2.md
# ============================================================


class Permission(SQLModel, table=True):
    """
    权限点字典

    职责：枚举系统所有可挂守卫的细粒度操作
    场景：路由守卫、前端按钮显隐、权限矩阵 UI
    可替换性：is_system=true 的权限由路由 registry 启动期自动注册（v4 策略表驱动），
              registry 不再声明的码软停 is_active=false 不删；管理员可后台增量加业务权限
    """
    __tablename__ = "permissions"

    id: str = Field(primary_key=True, index=True)
    # 权限码：MODULE.RESOURCE.ACTION，全局唯一
    code: str = Field(nullable=False, unique=True, index=True)
    name: str = Field(nullable=False)                # 中文显示名
    # 所属模块：FLOW / SETTINGS / ADFLOW / KIDOO
    module: str = Field(nullable=False, index=True)
    # 操作类型：VIEW / EDIT（v4 统一公式 RESOURCE.{VIEW|EDIT}）
    action: str = Field(nullable=False)
    note: Optional[str] = Field(nullable=True)
    is_system: bool = Field(default=False)           # 系统内置不可删
    is_active: bool = Field(default=True)            # 软停标记（registry 不再声明的废码停用不删）
    supports_own_scope: bool = Field(default=False)  # EDIT 是否支持 OWN 行级档（矩阵 UI 渲染三态）
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})


class RolePermission(SQLModel, table=True):
    """
    角色 ↔ 权限点 映射（带 scope 档位）

    职责：表达"某角色拥有哪个权限点 + 作用到谁的数据上（ALL/OWN）"
    场景：权限管理后台矩阵、登录时聚合用户权限
    可替换性：除 scope 外禁止业务字段；scope 档位扩展见 auth/constants.py
    """
    __tablename__ = "role_permissions"

    role_id: str = Field(primary_key=True, foreign_key="role_authorities.id")
    permission_id: str = Field(primary_key=True, foreign_key="permissions.id")
    # 行级档位：ALL=可操作任何人的数据 / OWN=仅自己的（复合 PK 保证同角色同码只有一档）
    scope: str = Field(default="ALL", nullable=False)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})


class UserRoleAssignment(SQLModel, table=True):
    """
    用户 ↔ 角色 关联（含作用域）

    职责：表达"某用户在哪个范围内拥有什么角色"
    场景：登录聚合权限、跨项目角色切换（MVP 仅 GLOBAL）
    可替换性：scope_type 字段预留 PROJECT 扩展，无需改 schema
    """
    __tablename__ = "user_role_assignments"

    id: str = Field(primary_key=True, index=True)
    user_id: str = Field(foreign_key="users.id", index=True, nullable=False)
    role_id: str = Field(foreign_key="role_authorities.id", nullable=False)
    # 作用域：GLOBAL / PROJECT（MVP 仅 GLOBAL；颗粒度定项目级，DEPARTMENT 不做）
    scope_type: str = Field(default="GLOBAL", nullable=False)
    # GLOBAL 时为 NULL；PROJECT 时填 project_id
    scope_id: Optional[str] = Field(default=None, index=True)
    granted_by: Optional[str] = Field(default=None)  # 授权人 user_id
    granted_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    expires_at: Optional[datetime] = Field(default=None)  # 临时权限可空
    is_active: bool = Field(default=True)


# ============================================================
# 应用版本档案 (CalVer + 构建指纹)
# ============================================================


class AppVersion(SQLModel, table=True):
    """
    应用版本档案表

    职责: 记录每次 build/deploy 的语义版本号 + 构建指纹, 仅 append 不更新
    场景: 后端启动写入当前版本; 前端轮询比对 build_uuid 触发刷新提示
    可替换性: 真源是根 VERSION + build-info.json, 本表只是落地副本; 删表后启动会重建
    """
    __tablename__ = "app_versions"

    id: str = Field(primary_key=True, index=True)
    version: str = Field(nullable=False, index=True)            # CalVer: YYYY.MAJOR.PATCH
    build_uuid: str = Field(nullable=False, unique=True, index=True)  # 构建指纹, 每次 build 必变
    built_at: datetime = Field(nullable=False)                   # 构建时刻 (来自 build-info.json)
    git_commit: Optional[str] = Field(default=None)              # 短 sha, 可能为空
    released_at: Optional[datetime] = Field(default=None, sa_column_kwargs={"server_default": func.now()})
    # 备用: 关联 release-notes 文件路径 (相对仓库根), 由 pusher 推送时填
    notes_path: Optional[str] = Field(default=None)


# ============================================================
# 系统级公用偏好 (全局 key-value, 与 user_preferences 个人偏好对仗)
# ============================================================


class SystemPreference(SQLModel, table=True):
    """
    系统级公用偏好表（全局，所有用户共享一份；与 UserPreference 个人偏好对仗）

    职责：按 key 存储任意全局配置，机制层不解释 value 语义
    场景：时间线显示上限及未来任何全局设置
    可替换性：key 点分命名空间隔离，新增配置只加 key 不动表结构
    Key 注册表：docs/backend/system/preference-keys.md
    """
    __tablename__ = "system_preferences"

    id: str = Field(primary_key=True, index=True)
    key: str = Field(nullable=False, unique=True, index=True)                 # 点分命名空间，全局唯一，见 pref_keys.py
    value: dict = Field(sa_column=Column(JSONB, nullable=False))              # 配置内容，策略层定义结构
    version: int = Field(default=1)                                          # 乐观锁
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
                                           "server_default": func.now(), "onupdate": func.now()})
