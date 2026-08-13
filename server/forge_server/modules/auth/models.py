# Forge Auth Module - Models
# 认证授权 v2 - 四件解耦：身份(users) / 凭证 / 终端 / 会话
# 详见 docs/backend/auth/specs/认证授权重设计_v2.md

from sqlmodel import SQLModel, Field
from sqlalchemy import Column, JSON, func, Text
from datetime import datetime
from typing import Optional


class UserCredential(SQLModel, table=True):
    """
    用户凭证表

    职责：解耦"身份"与"凭证"，支持密码 / TOTP / Passkey / SSO 多种凭证共存
    场景：登录验证、改密码历史时间线、未来扩展二步验证
    可替换性：type 字段路由不同凭证策略；metadata 容纳类型特有字段
    """
    __tablename__ = "user_credentials"

    id: str = Field(primary_key=True, index=True)
    user_id: str = Field(foreign_key="users.id", index=True, nullable=False)
    # 凭证类型：PASSWORD / TOTP / PASSKEY / WECOM_SSO（MVP 仅 PASSWORD）
    type: str = Field(nullable=False, index=True)
    # bcrypt 哈希 / TOTP seed / Passkey 公钥
    secret_hash: str = Field(sa_column=Column(Text, nullable=False))
    # 类型特有字段（盐版本、算法版本、Passkey 注册信息等）
    cred_metadata: Optional[dict] = Field(default=None, sa_column=Column(JSON))
    # 当前生效凭证 = true；改密 / 注销 / 重置后置 false
    is_active: bool = Field(default=True)
    # 失效时间（改密 / 主动注销 / 系统过期）
    revoked_at: Optional[datetime] = Field(default=None)
    # 失效原因：USER_CHANGE / ADMIN_RESET / EXPIRED
    revoked_reason: Optional[str] = Field(default=None)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
        "server_default": func.now()})
    updated_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
        "server_default": func.now(), "onupdate": func.now()})


class UserDevice(SQLModel, table=True):
    """
    用户设备表（仅 DCC 客户端使用）

    职责：基于硬件指纹识别可信终端，避免 DCC 落盘 token
    场景：DCC 首登绑定指纹，二次启动凭指纹自动换 session
    可替换性：通过 platform 字段路由不同指纹采集策略
    """
    __tablename__ = "user_devices"

    id: str = Field(primary_key=True, index=True)
    user_id: str = Field(foreign_key="users.id", index=True, nullable=False)
    # 平台：WIN / MAC / LINUX
    platform: str = Field(nullable=False)
    # 原始拼接（cpuid:xxx|board:yyy），便于排查
    fingerprint_raw: str = Field(sa_column=Column(Text, nullable=False))
    # sha256(raw + salt)，唯一索引用于快速比对
    fingerprint_hash: str = Field(nullable=False, unique=True, index=True)
    # 用户友好名："灯光部 张三 工作站"
    device_label: Optional[str] = Field(default=None)
    # "Windows 11 / Intel i9"
    os_summary: Optional[str] = Field(default=None)
    # 信任有效期；过期需重输密码
    trusted_until: Optional[datetime] = Field(default=None)
    last_seen_at: Optional[datetime] = Field(default=None)
    last_ip: Optional[str] = Field(default=None)
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
        "server_default": func.now()})


class UserSession(SQLModel, table=True):
    """
    用户会话表（Web Cookie / DCC 内存 token 共用）

    职责：会话载体，所有 session 有状态（DB 查表），可即时吊销
    场景：登录后挂会话，每次请求滑动续期 30 天，归档 / 改密时批量 revoke
    可替换性：client_kind 字段区分 WEB / DCC，未来扩展 MOBILE 仅新增枚举值
    """
    __tablename__ = "user_sessions"

    id: str = Field(primary_key=True, index=True)
    user_id: str = Field(foreign_key="users.id", index=True, nullable=False)
    # DCC 必填；Web 为 NULL
    device_id: Optional[str] = Field(
        default=None, foreign_key="user_devices.id", index=True)
    # 客户端类型：WEB / DCC
    client_kind: str = Field(nullable=False)
    # sha256(随机 UUID)，Cookie/Header 值本身不落盘
    session_token_hash: str = Field(nullable=False, unique=True, index=True)
    issued_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
        "server_default": func.now()})
    expires_at: datetime = Field(nullable=False)
    # 每次有效请求更新 + 滑动续期 expires_at
    last_seen_at: Optional[datetime] = Field(default=None)
    # 主动登出 / 改密 / 用户归档 / 设备替换
    revoked_at: Optional[datetime] = Field(default=None)
    revoked_reason: Optional[str] = Field(default=None)
    user_agent: Optional[str] = Field(default=None, sa_column=Column(Text))
    ip_address: Optional[str] = Field(default=None)


class PasswordSetupToken(SQLModel, table=True):
    """
    首次设密一次性令牌

    职责：bootstrap 流程为已有 User 预留账号 (无 credential), 用户首次登录
    时后端检测到无 credential, 颁发该 token; 用户凭此 token 调
    /auth/setup-password 完成设密. 用一次即失效, 防止"未设密账号"被抢占.
    场景：批量导入 users 后, 各成员首次登录 → 自助设密
    可替换性：token 体系完全在本表内闭环; 业务路由只依赖
    service.issue_setup_token / consume_setup_token, 替换为其它机制 (邮件
    验证 / 短信验证码) 只改 service.
    """
    __tablename__ = "password_setup_tokens"

    id: str = Field(primary_key=True, index=True)
    user_id: str = Field(foreign_key="users.id", index=True, nullable=False)
    # sha256(raw_token); raw 仅返回客户端一次
    token_hash: str = Field(nullable=False, unique=True, index=True)
    issued_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
        "server_default": func.now()})
    # 默认 24 小时 TTL (config.SETUP_TOKEN_TTL_HOURS 可调)
    expires_at: datetime = Field(nullable=False)
    # 用一次即写入, 二次校验直接 reject
    used_at: Optional[datetime] = Field(default=None)
    # 触发 token 颁发时的客户端信息, 仅审计用
    user_agent: Optional[str] = Field(default=None, sa_column=Column(Text))
    ip_address: Optional[str] = Field(default=None)


class AuthFailedAttempt(SQLModel, table=True):
    """
    登录失败计数表

    职责：暴力破解防护，按邮箱 + IP 聚合
    场景：连续 10 次失败 → 锁 15 分钟（两值环境变量可调）
    可替换性：清理策略可后接定时任务（MVP 不清理保留作审计）
    """
    __tablename__ = "auth_failed_attempts"

    id: str = Field(primary_key=True, index=True)
    # 邮箱（小写归一化）
    identifier: str = Field(nullable=False, index=True)
    ip_address: Optional[str] = Field(default=None)
    attempts: int = Field(default=1)
    first_failed_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
        "server_default": func.now()})
    last_failed_at: Optional[datetime] = Field(default=None, sa_column_kwargs={
        "server_default": func.now(), "onupdate": func.now()})
    # 当前锁定到期时间；NULL 表示未锁定
    locked_until: Optional[datetime] = Field(default=None)
