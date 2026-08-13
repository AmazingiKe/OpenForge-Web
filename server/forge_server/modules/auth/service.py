# Forge Auth Module - Service
# 认证 v2 核心业务逻辑，详见 docs/backend/auth/specs/认证授权重设计_v2.md §5
#
# 职责：
#   - 登录/登出：会话有状态，sessionId 散列入库
#   - 注册/审批：is_active + is_pending_approval 双布尔表达状态
#   - 改密：credentials 时间线 + 踢其他 session
#   - 失败限流：10 次 / 15 分钟（可配）
#   - 长期休眠：login lazy 触发，is_active=false 归档
#   - 归档即下线：副作用 revoke 所有 session

import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import uuid4

# 邮箱格式正则（最小可用，前端已校验，服务端做兜底）
_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

from sqlalchemy import text
from sqlmodel import Session, select

from forge_core.logger import logger
from forge_server.core.auth_utils import hash_password, verify_password
from forge_server.core.config import config
from forge_server.modules.auth.constants import ROLE_ARTIST, SCOPE_ALL
from forge_server.modules.auth.models import (
    AuthFailedAttempt,
    PasswordSetupToken,
    UserCredential,
    UserSession,
)
from forge_server.modules.organization.models import User
from forge_server.modules.system.models import (
    Permission,
    RoleAuthority,
    RolePermission,
    UserRoleAssignment,
)

# 自助注册默认角色 code（对应 role_authorities.code，id 由 seed 用 uuid 生成）
DEFAULT_REGISTER_ROLE_CODE = ROLE_ARTIST


# ============================================================
# 异常类型
# ============================================================


class AuthError(Exception):
    """认证业务异常基类（由 router 转 HTTPException）"""
    def __init__(self, code: str, message: str, status: int = 401):
        self.code = code
        self.message = message
        self.status = status
        super().__init__(message)


# ============================================================
# 工具函数
# ============================================================


def _now() -> datetime:
    """统一使用 UTC naive datetime，与现有列保持一致"""
    return datetime.utcnow()


def _hash_token(raw_token: str) -> str:
    """sha256(token)，会话 token 散列后入库"""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _generate_session_token() -> str:
    """32 字节随机 token（base64 ≈ 43 字符）"""
    return secrets.token_urlsafe(32)


def _normalize_email(email: str) -> str:
    return email.strip().lower()


# ============================================================
# 失败限流
# ============================================================


def _check_lock(session: Session, identifier: str) -> None:
    """检查邮箱当前是否在锁定期"""
    stmt = select(AuthFailedAttempt).where(AuthFailedAttempt.identifier == identifier)
    row = session.exec(stmt).first()
    if not row or not row.locked_until:
        return
    if row.locked_until > _now():
        remaining = int((row.locked_until - _now()).total_seconds() / 60) + 1
        raise AuthError(
            code="LOCKED",
            message=f"登录失败次数过多，请 {remaining} 分钟后再试",
            status=423,
        )


def _record_failure(session: Session, identifier: str, ip: Optional[str]) -> None:
    """登录失败 +1，达到阈值则锁定"""
    stmt = select(AuthFailedAttempt).where(AuthFailedAttempt.identifier == identifier)
    row = session.exec(stmt).first()
    if row:
        row.attempts += 1
        row.last_failed_at = _now()
        if row.attempts >= config.LOGIN_MAX_ATTEMPTS:
            row.locked_until = _now() + timedelta(minutes=config.LOGIN_LOCK_MINUTES)
            row.attempts = 0  # 锁定后清零，下个周期重新计
    else:
        row = AuthFailedAttempt(
            id=str(uuid4()),
            identifier=identifier,
            ip_address=ip,
            attempts=1,
            first_failed_at=_now(),
            last_failed_at=_now(),
        )
    session.add(row)
    session.commit()


def _clear_failures(session: Session, identifier: str) -> None:
    """登录成功后清零失败计数"""
    session.exec(
        text("DELETE FROM auth_failed_attempts WHERE identifier = :id"),
        params={"id": identifier},
    )
    session.commit()


# ============================================================
# 会话管理
# ============================================================


def create_session(
    session: Session,
    user_id: str,
    client_kind: str,
    *,
    device_id: Optional[str] = None,
    user_agent: Optional[str] = None,
    ip: Optional[str] = None,
) -> tuple[str, int]:
    """
    创建新会话，返回 (raw_token, expires_in_seconds)
    raw_token 仅返回一次，需 Set-Cookie 给客户端；DB 只存 hash
    """
    raw_token = _generate_session_token()
    token_hash = _hash_token(raw_token)
    ttl_seconds = config.SESSION_TTL_DAYS * 86400
    expires_at = _now() + timedelta(seconds=ttl_seconds)

    row = UserSession(
        id=str(uuid4()),
        user_id=user_id,
        device_id=device_id,
        client_kind=client_kind,
        session_token_hash=token_hash,
        issued_at=_now(),
        expires_at=expires_at,
        last_seen_at=_now(),
        user_agent=user_agent,
        ip_address=ip,
    )
    session.add(row)
    session.commit()
    return raw_token, ttl_seconds


def resolve_session(session: Session, raw_token: str) -> Optional[UserSession]:
    """
    凭 raw_token 找当前有效会话，同时滑动续期 expires_at
    返回 None 表示无效（不存在 / 已 revoke / 已过期）
    """
    if not raw_token:
        return None
    token_hash = _hash_token(raw_token)
    stmt = select(UserSession).where(UserSession.session_token_hash == token_hash)
    row = session.exec(stmt).first()
    if not row:
        return None
    if row.revoked_at:
        return None
    if row.expires_at < _now():
        return None

    # 滑动窗口续期
    row.last_seen_at = _now()
    row.expires_at = _now() + timedelta(days=config.SESSION_TTL_DAYS)
    session.add(row)
    session.commit()
    return row


def revoke_session(session: Session, session_id: str, reason: str) -> None:
    """主动登出 / 单个会话吊销"""
    row = session.get(UserSession, session_id)
    if not row or row.revoked_at:
        return
    row.revoked_at = _now()
    row.revoked_reason = reason
    session.add(row)
    session.commit()


def list_active_sessions(session: Session, user_id: str) -> list[UserSession]:
    """
    列出用户所有「仍有效」会话: 未吊销 + 未过期
    按最后活跃时间倒序, 供「登录设备」页消费
    """
    stmt = (
        select(UserSession)
        .where(
            UserSession.user_id == user_id,
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > _now(),
        )
        .order_by(UserSession.last_seen_at.desc())
    )
    return list(session.exec(stmt).all())


def revoke_own_session(session: Session, user_id: str, session_id: str, reason: str) -> bool:
    """
    吊销「属于本人」的指定会话, 返回是否命中
    归属校验内置于此: 非本人会话一律视为未命中 (返回 False), 调用方据此回 404
    防止越权吊销他人 session
    """
    row = session.get(UserSession, session_id)
    if not row or row.user_id != user_id:
        return False
    if row.revoked_at:
        return True  # 已吊销视为幂等成功
    row.revoked_at = _now()
    row.revoked_reason = reason
    session.add(row)
    session.commit()
    return True


def revoke_all_user_sessions(session: Session, user_id: str, reason: str, *, except_session_id: Optional[str] = None) -> int:
    """
    踢用户所有会话（归档 / 改密码场景）
    except_session_id 可保留当前会话（改密时本人不被踢）
    """
    sql = "UPDATE user_sessions SET revoked_at = NOW(), revoked_reason = :r " \
          "WHERE user_id = :u AND revoked_at IS NULL"
    params = {"r": reason, "u": user_id}
    if except_session_id:
        sql += " AND id <> :sid"
        params["sid"] = except_session_id
    result = session.exec(text(sql), params=params)
    session.commit()
    return result.rowcount or 0


# ============================================================
# 密码 / 凭证
# ============================================================


def _get_active_password_credential(session: Session, user_id: str) -> Optional[UserCredential]:
    stmt = select(UserCredential).where(
        UserCredential.user_id == user_id,
        UserCredential.type == "PASSWORD",
        UserCredential.is_active == True,
    )
    return session.exec(stmt).first()


def _get_last_password_credential(session: Session, user_id: str) -> Optional[UserCredential]:
    """查最近一条密码凭证（含 revoked），用于"新密码不能等于上次"校验"""
    stmt = (
        select(UserCredential)
        .where(UserCredential.user_id == user_id, UserCredential.type == "PASSWORD")
        .order_by(UserCredential.created_at.desc())
    )
    return session.exec(stmt).first()


def create_password_credential(session: Session, user_id: str, plain_password: str) -> None:
    """新插一条 PASSWORD 凭证；调用方负责先 revoke 老凭证"""
    cred = UserCredential(
        id=str(uuid4()),
        user_id=user_id,
        type="PASSWORD",
        secret_hash=hash_password(plain_password),
        is_active=True,
    )
    session.add(cred)
    session.commit()


def revoke_password_credentials(session: Session, user_id: str, reason: str) -> None:
    """老 PASSWORD 凭证置 false"""
    session.exec(
        text(
            "UPDATE user_credentials SET is_active = FALSE, revoked_at = NOW(), revoked_reason = :r "
            "WHERE user_id = :u AND type = 'PASSWORD' AND is_active = TRUE"
        ),
        params={"r": reason, "u": user_id},
    )
    session.commit()


# ============================================================
# 首次设密 token (bootstrap 流程)
# ============================================================


def issue_setup_token(
    session: Session,
    user_id: str,
    *,
    user_agent: Optional[str] = None,
    ip: Optional[str] = None,
) -> tuple[str, int]:
    """
    颁发一次性首次设密 token, 返回 (raw_token, ttl_seconds)

    raw 仅返回客户端一次; DB 只存 hash. 同一用户每次调用都生成新 token,
    不复用历史 (避免历史 token 泄漏后被滥用).
    """
    raw_token = _generate_session_token()
    token_hash = _hash_token(raw_token)
    ttl_seconds = config.SETUP_TOKEN_TTL_HOURS * 3600
    expires_at = _now() + timedelta(seconds=ttl_seconds)

    row = PasswordSetupToken(
        id=str(uuid4()),
        user_id=user_id,
        token_hash=token_hash,
        issued_at=_now(),
        expires_at=expires_at,
        user_agent=user_agent,
        ip_address=ip,
    )
    session.add(row)
    session.commit()
    return raw_token, ttl_seconds


def consume_setup_token(session: Session, raw_token: str) -> str:
    """
    校验并核销 token, 返回 user_id

    任何失败 (不存在 / 过期 / 已用) 一律抛 INVALID_SETUP_TOKEN, 不区分原因
    避免向攻击者透露 token 状态.
    """
    if not raw_token:
        raise AuthError("INVALID_SETUP_TOKEN", "无效或已过期的设密链接", status=400)
    token_hash = _hash_token(raw_token)
    row = session.exec(
        select(PasswordSetupToken).where(PasswordSetupToken.token_hash == token_hash)
    ).first()
    if not row:
        raise AuthError("INVALID_SETUP_TOKEN", "无效或已过期的设密链接", status=400)
    if row.used_at:
        raise AuthError("INVALID_SETUP_TOKEN", "无效或已过期的设密链接", status=400)
    if row.expires_at < _now():
        raise AuthError("INVALID_SETUP_TOKEN", "无效或已过期的设密链接", status=400)

    row.used_at = _now()
    session.add(row)
    session.commit()
    return row.user_id


def setup_initial_password(
    session: Session,
    raw_token: str,
    new_password: str,
    *,
    user_agent: Optional[str] = None,
    ip: Optional[str] = None,
) -> tuple[User, str, int]:
    """
    首次设密主流程: 核销 token → 创建 credential → 直接发 session

    返回 (user, raw_session_token, ttl_seconds), 调用方负责 Set-Cookie.
    幂等失败: token 已 used / 过期 / 用户已设密 都拒绝.
    """
    if len(new_password) < 8:
        raise AuthError("WEAK_PASSWORD", "密码至少 8 位", status=400)

    user_id = consume_setup_token(session, raw_token)
    user = session.get(User, user_id)
    if not user:
        raise AuthError("USER_NOT_FOUND", "用户不存在", status=404)
    if not user.is_active:
        raise AuthError("ACCOUNT_DISABLED", "账号已停用", status=403)

    # 双保险: 若期间已有 credential (并发 / 走过别的路径), 拒绝重设
    existing = _get_active_password_credential(session, user_id)
    if existing:
        raise AuthError("ALREADY_HAS_PASSWORD", "该账号已设置密码, 请直接登录", status=409)

    create_password_credential(session, user_id, new_password)

    # 顺手吊销该用户所有未消费的 setup token, 避免多 token 同时挂着
    session.exec(
        text(
            "UPDATE password_setup_tokens SET used_at = NOW() "
            "WHERE user_id = :u AND used_at IS NULL"
        ),
        params={"u": user_id},
    )

    user.last_seen_at = _now()
    session.add(user)
    session.commit()

    raw_session, ttl = create_session(
        session, user_id, client_kind="WEB", user_agent=user_agent, ip=ip
    )
    logger.info("首次设密成功并自动登录: user_id=%s", user_id)
    return user, raw_session, ttl


# ============================================================
# 长期休眠（lazy 触发）
# ============================================================


def _check_inactivity(session: Session, user: User) -> None:
    """登录前检查：超过 INACTIVITY_DAYS 未活跃 → 自动归档"""
    if user.last_seen_at is None:
        return
    threshold = _now() - timedelta(days=config.INACTIVITY_DAYS)
    if user.last_seen_at < threshold:
        user.is_active = False
        session.add(user)
        session.commit()
        raise AuthError(
            code="INACTIVITY_ARCHIVED",
            message="账号长期未使用已归档，请联系管理员激活",
            status=403,
        )


# ============================================================
# 登录
# ============================================================


class NeedsInitialPasswordSignal(Exception):
    """
    非错误: 标识"该账号尚未设密, 走首次设密分支"

    router 捕获后返回 200 + setup_token, 前端切换为设密卡片. 单独定义而不
    复用 AuthError 是为了语义清晰: 这是预期流程的一个分支, 不是登录失败.
    """
    def __init__(self, user_id: str, setup_token: str, ttl_seconds: int):
        self.user_id = user_id
        self.setup_token = setup_token
        self.ttl_seconds = ttl_seconds


def login_with_password(
    session: Session,
    email: str,
    password: str,
    *,
    user_agent: Optional[str] = None,
    ip: Optional[str] = None,
) -> tuple[User, str, int]:
    """
    Web 登录主流程
    返回 (user, raw_token, expires_in_seconds)

    特殊分支: 若账号存在但无 active credential, 抛 NeedsInitialPasswordSignal
    (非错误), 由 router 转 200 + setup_token, 引导用户走首次设密流程.
    """
    email = _normalize_email(email)
    _check_lock(session, email)

    # 查用户
    user = session.exec(select(User).where(User.email == email)).first()
    if not user:
        _record_failure(session, email, ip)
        raise AuthError("INVALID_CREDENTIALS", "邮箱或密码错误")

    if user.is_pending_approval:
        raise AuthError("PENDING_APPROVAL", "账号待审批，请联系管理员", status=403)
    if not user.is_active:
        raise AuthError("ACCOUNT_DISABLED", "账号已停用", status=403)

    # 长期休眠 lazy 触发
    _check_inactivity(session, user)

    # 验密
    cred = _get_active_password_credential(session, user.id)
    if not cred:
        # 首次设密分支: 该账号由 bootstrap 预留, 还没设密
        # 颁发一次性 token 让用户走 /auth/setup-password
        raw_setup, ttl = issue_setup_token(session, user.id, user_agent=user_agent, ip=ip)
        logger.info("登录触发首次设密分支: %s", email)
        raise NeedsInitialPasswordSignal(user.id, raw_setup, ttl)
    if not verify_password(password, cred.secret_hash):
        _record_failure(session, email, ip)
        raise AuthError("INVALID_CREDENTIALS", "邮箱或密码错误")

    _clear_failures(session, email)

    # 更新 last_seen_at
    user.last_seen_at = _now()
    session.add(user)
    session.commit()

    raw_token, ttl = create_session(
        session, user.id, client_kind="WEB", user_agent=user_agent, ip=ip
    )
    logger.info("用户登录成功: %s", email)
    return user, raw_token, ttl


# ============================================================
# 注册
# ============================================================


def register(
    session: Session,
    *,
    real_name: str,
    nickname: Optional[str],
    email: str,
    password: str,
) -> User:
    """
    自助注册：创建 is_active=false + is_pending_approval=true 的待审批账号
    并赋予 ARTIST 角色作为默认
    """
    email = _normalize_email(email)
    if not _EMAIL_RE.match(email):
        raise AuthError("INVALID_EMAIL", "邮箱格式不正确", status=400)
    if len(password) < 8:
        raise AuthError("WEAK_PASSWORD", "密码至少 8 位", status=400)
    if len(real_name.strip()) < 2:
        raise AuthError("INVALID_NAME", "请输入真实姓名（至少 2 个字符）", status=400)

    # 邮箱唯一性
    exists = session.exec(select(User).where(User.email == email)).first()
    if exists:
        raise AuthError("EMAIL_EXISTS", "该邮箱已注册", status=400)

    # 原子事务：user + credential + role_assignment 必须一起成功或一起失败
    user_id = str(uuid4())
    user = User(
        id=user_id,
        name=real_name.strip(),
        nickname=(nickname.strip() if nickname else None),
        email=email,
        # 占位三件套留 NULL（按 docs §2.1 设计）
        department_id=None,
        level_id=None,
        type_id="",
        is_active=False,
        is_pending_approval=True,
    )
    cred = UserCredential(
        id=str(uuid4()),
        user_id=user_id,
        type="PASSWORD",
        secret_hash=hash_password(password),
        is_active=True,
    )
    # 按 code 反查真实 UUID，避免硬编码 id 与 seed 漂移
    default_role_id = session.exec(
        select(RoleAuthority.id).where(RoleAuthority.code == DEFAULT_REGISTER_ROLE_CODE)
    ).first()
    if not default_role_id:
        raise AuthError(
            "ROLE_NOT_SEEDED",
            f"默认角色 {DEFAULT_REGISTER_ROLE_CODE} 未初始化，请先运行 seed",
            status=500,
        )
    role_assignment = UserRoleAssignment(
        id=str(uuid4()),
        user_id=user_id,
        role_id=default_role_id,
        scope_type="GLOBAL",
        scope_id=None,
        is_active=True,
    )
    # 必须先 flush user 让 FK 可见，再 add 子表
    session.add(user)
    session.flush()
    session.add(cred)
    session.add(role_assignment)
    session.commit()
    logger.info("自助注册成功（待审批）: %s", email)
    return user


# ============================================================
# 改密码
# ============================================================


def change_password(
    session: Session,
    user_id: str,
    old_password: str,
    new_password: str,
    *,
    current_session_id: Optional[str] = None,
) -> None:
    if len(new_password) < 8:
        raise AuthError("WEAK_PASSWORD", "新密码至少 8 位", status=400)

    cred = _get_active_password_credential(session, user_id)
    if not cred or not verify_password(old_password, cred.secret_hash):
        raise AuthError("INVALID_OLD_PASSWORD", "旧密码错误", status=400)

    # 新密码不得等于上次（仅查最近一条）
    last = _get_last_password_credential(session, user_id)
    if last and verify_password(new_password, last.secret_hash):
        raise AuthError("SAME_AS_LAST", "新密码不能与上次密码相同", status=400)

    revoke_password_credentials(session, user_id, reason="USER_CHANGE")
    create_password_credential(session, user_id, new_password)
    # 踢除当前外所有 session
    revoke_all_user_sessions(session, user_id, reason="PASSWORD_CHANGED", except_session_id=current_session_id)
    logger.info("改密成功: user_id=%s", user_id)


# ============================================================
# 审批
# ============================================================


def list_pending_users(session: Session) -> list[User]:
    stmt = (
        select(User)
        .where(User.is_pending_approval == True)
        .order_by(User.created_at.desc())
    )
    return list(session.exec(stmt).all())


def approve_user(
    session: Session,
    user_id: str,
    *,
    department_id: str,
    level_id: str,
    role_id: Optional[str] = None,
    granted_by: Optional[str] = None,
) -> User:
    user = session.get(User, user_id)
    if not user:
        raise AuthError("USER_NOT_FOUND", "用户不存在", status=404)
    if not user.is_pending_approval:
        raise AuthError("NOT_PENDING", "该用户无需审批", status=400)

    user.is_active = True
    user.is_pending_approval = False
    user.department_id = department_id
    user.level_id = level_id
    session.add(user)
    session.commit()

    # 若给了新角色，覆盖默认 ARTIST 分配
    if role_id:
        session.exec(
            text(
                "UPDATE user_role_assignments SET is_active = FALSE "
                "WHERE user_id = :u AND scope_type = 'GLOBAL'"
            ),
            params={"u": user_id},
        )
        new_assign = UserRoleAssignment(
            id=str(uuid4()),
            user_id=user_id,
            role_id=role_id,
            scope_type="GLOBAL",
            granted_by=granted_by,
            is_active=True,
        )
        session.add(new_assign)
        session.commit()

    logger.info("用户审批通过: %s", user.email)
    return user


def reject_user(session: Session, user_id: str) -> User:
    """
    审批拒绝 = 归档语义:
      - is_pending_approval=false  (移出待审批队列)
      - is_active=false            (保持禁止登录)
      - 不删 user 记录, 保留审计痕迹
    """
    user = session.get(User, user_id)
    if not user:
        raise AuthError("USER_NOT_FOUND", "用户不存在", status=404)
    if not user.is_pending_approval:
        raise AuthError("NOT_PENDING", "该用户无需审批", status=400)

    user.is_pending_approval = False
    user.is_active = False
    session.add(user)
    session.commit()
    logger.info("用户审批拒绝 (归档): %s", user.email)
    return user


# ============================================================
# 当前用户 + 权限聚合
# ============================================================


def assign_role_to_user(
    session: Session,
    user_id: str,
    role_code: str,
    *,
    granted_by: Optional[str] = None,
    replace_existing: bool = True,
) -> None:
    """
    给用户挂角色 (GLOBAL scope), 幂等

    replace_existing=True 时, 先将该用户其它 GLOBAL 角色置 inactive, 然后
    插入新角色; 适合"重置为单角色"语义. False 时只追加, 不动旧的.
    """
    # 解析 role_code -> role_id
    role_row = session.exec(
        text("SELECT id FROM role_authorities WHERE code = :c"),
        params={"c": role_code},
    ).first()
    if not role_row:
        raise AuthError("ROLE_NOT_FOUND", f"角色 {role_code} 不存在", status=404)
    role_id = role_row[0]

    # 已挂同角色 → 直接确保激活
    existing = session.exec(
        text(
            "SELECT id FROM user_role_assignments "
            "WHERE user_id = :u AND role_id = :r AND scope_type = 'GLOBAL'"
        ),
        params={"u": user_id, "r": role_id},
    ).first()
    if existing:
        session.exec(
            text(
                "UPDATE user_role_assignments SET is_active = TRUE "
                "WHERE id = :id"
            ),
            params={"id": existing[0]},
        )
        session.commit()
        return

    if replace_existing:
        session.exec(
            text(
                "UPDATE user_role_assignments SET is_active = FALSE "
                "WHERE user_id = :u AND scope_type = 'GLOBAL'"
            ),
            params={"u": user_id},
        )

    session.add(UserRoleAssignment(
        id=str(uuid4()),
        user_id=user_id,
        role_id=role_id,
        scope_type="GLOBAL",
        scope_id=None,
        granted_by=granted_by,
        is_active=True,
    ))
    session.commit()


def bootstrap_attach_email_and_role(
    session: Session,
    user_id: str,
    *,
    email: str,
    role_code: str,
    granted_by: Optional[str] = None,
) -> User:
    """
    把已存在 User 升级为可登录账号: 补 email + 挂角色 + 激活

    不动: 现有 UUID / 引用关系 / 中文姓名等业务字段
    不建: AuthCredential (留给用户首次登录走 setup-password 流程)
    幂等: 邮箱已是同一值 → no-op; 角色已挂 → 确保激活

    邮箱冲突: 别的 user 已占用同邮箱 → 抛 EMAIL_EXISTS
    """
    email = _normalize_email(email)
    if not _EMAIL_RE.match(email):
        raise AuthError("INVALID_EMAIL", f"邮箱格式不正确: {email}", status=400)

    user = session.get(User, user_id)
    if not user:
        raise AuthError("USER_NOT_FOUND", f"用户不存在: {user_id}", status=404)

    # 邮箱唯一性: 排除自己后是否冲突
    conflict = session.exec(
        select(User).where(User.email == email, User.id != user_id)
    ).first()
    if conflict:
        raise AuthError(
            "EMAIL_EXISTS",
            f"邮箱 {email} 已被 user_id={conflict.id} ({conflict.name}) 占用",
            status=409,
        )

    user.email = email
    user.is_active = True
    user.is_pending_approval = False
    session.add(user)
    session.commit()

    assign_role_to_user(session, user_id, role_code, granted_by=granted_by)
    return user


def get_user_permissions(session: Session, user_id: str) -> tuple[list[str], dict[str, str]]:
    """
    返回 (role_codes, {permission_code: scope})
    一次性聚合该用户所有角色 + 所有权限点（MVP 仅 GLOBAL 作用域）

    v4 语义:
      - 软停的权限点 (is_active=FALSE) 不聚合
      - 多角色对同一权限码取最宽 scope (ALL > OWN)
      - 路由层判定只看"码在不在" (dict 的 in 语义与旧 list 一致),
        行级 OWN 判定走 authz.can
    """
    # 角色
    role_rows = session.exec(
        text(
            "SELECT ra.code FROM role_authorities ra "
            "JOIN user_role_assignments ura ON ura.role_id = ra.id "
            "WHERE ura.user_id = :u AND ura.is_active = TRUE"
        ),
        params={"u": user_id},
    ).all()
    role_codes = [r[0] for r in role_rows]

    # 权限点 (带 scope)
    perm_rows = session.exec(
        text(
            "SELECT p.code, rp.scope FROM permissions p "
            "JOIN role_permissions rp ON rp.permission_id = p.id "
            "JOIN user_role_assignments ura ON ura.role_id = rp.role_id "
            "WHERE ura.user_id = :u AND ura.is_active = TRUE AND p.is_active = TRUE"
        ),
        params={"u": user_id},
    ).all()
    perms: dict[str, str] = {}
    for code, scope in perm_rows:
        existing_scope = perms.get(code)
        if existing_scope is None:
            perms[code] = scope
        elif existing_scope != SCOPE_ALL and scope == SCOPE_ALL:
            # 多角色同码: ALL 覆盖 OWN
            perms[code] = scope
    return role_codes, perms
