# Forge Auth Module - Schemas v2
# 详见 docs/backend/auth/specs/认证授权重设计_v2.md §6 API 设计

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, field_serializer

from forge_server.modules.storage import resolve_avatar_url


# ============================================================
# 登录 / 注册
# ============================================================


class LoginRequest(BaseModel):
    """Web 登录请求"""
    email: str
    password: str


class LoginResponse(BaseModel):
    """登录成功响应（Cookie 已 Set-Cookie，body 仅返回基本信息）"""
    user_id: str
    expires_in: int  # 秒


class NeedsInitialPasswordResponse(BaseModel):
    """登录时检测到账号无 credential, 引导走首次设密分支 (HTTP 200, code 区分)"""
    code: str = "NEEDS_INITIAL_PASSWORD"
    message: str = "首次登录, 请设置密码"
    user_id: str
    # 一次性设密 token, 前端持有后立即调 /auth/setup-password
    setup_token: str
    expires_in: int


class SetupPasswordRequest(BaseModel):
    """首次设密请求"""
    setup_token: str
    new_password: str


class RegisterRequest(BaseModel):
    """自助注册请求"""
    real_name: str
    nickname: Optional[str] = None
    email: str
    password: str


class RegisterResponse(BaseModel):
    user_id: str
    message: str = "账号已创建，等待管理员审批"


# ============================================================
# 当前用户 / 权限
# ============================================================


class CurrentUserResponse(BaseModel):
    """GET /account/info 返回值：用户身份 + 扁平权限码列表"""
    user_id: str
    name: str
    nickname: Optional[str]
    email: Optional[str]
    phone: Optional[str]
    avatar: Optional[str]
    department_id: Optional[str]
    level_id: Optional[str]
    is_active: bool
    is_pending_approval: bool
    role_codes: list[str]                # 该用户拥有的所有角色 code
    permissions: list[str]               # 扁平权限码列表（前端 usePermission hook 直接用）
    # 权限码 → scope（ALL/OWN）；v4 增量字段，permissions 保持不变（DCC 客户端共用零破坏）
    permission_scopes: dict[str, str] = {}

    # 输出时把 avatar 裸 key 解析成 /uploads/... URL (存储值不变), 前端可直接 <img src>
    @field_serializer("avatar")
    def _serialize_avatar(self, value: Optional[str]) -> Optional[str]:
        return resolve_avatar_url(value)


# ============================================================
# 登录设备 / 会话
# ============================================================


class SessionItem(BaseModel):
    """GET /account/sessions 单条: 一台设备/浏览器的活跃会话"""
    session_id: str
    client_kind: str                     # WEB / DCC
    user_agent: Optional[str]            # 原始 UA, 前端解析成「浏览器·系统」
    ip_address: Optional[str]
    issued_at: Optional[datetime]        # 首次登录时间
    last_seen_at: Optional[datetime]     # 最后活跃时间
    is_current: bool                     # 是否本次请求所用会话 (不可在列表内吊销)


# ============================================================
# 改密码
# ============================================================


class ChangePasswordRequest(BaseModel):
    old_password: str
    new_password: str


# ============================================================
# 审批
# ============================================================


class PendingUserItem(BaseModel):
    user_id: str
    name: str
    nickname: Optional[str]
    email: Optional[str]
    created_at: Optional[datetime]


class ApproveUserRequest(BaseModel):
    department_id: str
    level_id: str
    role_id: Optional[str] = None        # 不传则保留注册时分配的 ARTIST
