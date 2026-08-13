"""
WeComUser ↔ Forge User 身份关联服务

整体思路:
- 以 Forge 用户为主体，从企业微信全量数据库匹配对应的WeComUser
- 采用三级降级策略: phone → email → name
- 若中文名重名（多个候选），记录为 conflict，不写入
- 对已有 ACTIVE 关联的用户跳过，避免重复处理
- corp_id 统一从 settings.WECOM_CORP_ID 读取，单企业部署无需参数传入
"""

import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
from enum import Enum

from sqlalchemy import text
from sqlmodel import Session, select

from ..core.database import engine
from ..core.models import (
    WeComUserLink,
    WeComUser,
)

logger = logging.getLogger("wecom_service.services.link_service")


class LinkResultStatus(str, Enum):
    """单条关联结果状态"""
    LINKED = "linked"            # 新建关联成功
    ALREADY = "already"          # 已有 ACTIVE 关联，跳过
    CONFLICT = "conflict"        # 中文名重名，候选多个，不写入
    UNMATCHED = "unmatched"      # 没有任何字段匹配到


class LinkBatchResult:
    """批量关联操作的聚合结果"""

    def __init__(self):
        self.total_wecom_users = 0
        self.linked_count = 0
        self.already_count = 0
        self.conflict_count = 0
        self.unmatched_count = 0
        self.details: List[Dict[str, Any]] = []

    def to_dict(self) -> Dict[str, Any]:
        return {
            "total_wecom_users": self.total_wecom_users,
            "linked_count": self.linked_count,
            "already_count": self.already_count,
            "conflict_count": self.conflict_count,
            "unmatched_count": self.unmatched_count,
            "details": self.details,
        }


async def link_all_wecom_users(force: bool = False) -> LinkBatchResult:
    """
    批量关联所有 WeComUser 到 Forge users

    Args:
        force: 是否强制覆盖已有的 ACTIVE 关联 (默认跳过)

    Returns:
        LinkBatchResult - 包含关联统计和详情
    """
    result = LinkBatchResult()

    with Session(engine) as session:
        # Step 1: 加载所有启用的 WeComUser
        wecom_users = session.exec(
            select(WeComUser).where(WeComUser.enable == 1)
        ).all()
        result.total_wecom_users = len(wecom_users)

        logger.info(f"[关联任务] 开始处理 {len(wecom_users)} 个企业微信用户，force={force}")

        # Step 2: 原生SQL加载Forge users并建立索引
        forge_users_by_mobile, forge_users_by_email, forge_users_by_name = (
            _load_forge_users_indexes()
        )

        # Step 3: 遍历每个 WeComUser 进行匹配和写入
        for wecom_user in wecom_users:
            link_result = _link_single_wecom_user_internal(
                wecom_user=wecom_user,
                force=force,
                session=session,
                by_mobile=forge_users_by_mobile,
                by_email=forge_users_by_email,
                by_name=forge_users_by_name,
            )

            if link_result["status"] == LinkResultStatus.LINKED:
                result.linked_count += 1
            elif link_result["status"] == LinkResultStatus.ALREADY:
                result.already_count += 1
            elif link_result["status"] == LinkResultStatus.CONFLICT:
                result.conflict_count += 1
            elif link_result["status"] == LinkResultStatus.UNMATCHED:
                result.unmatched_count += 1

            result.details.append(link_result)

        session.commit()

    logger.info(
        f"[关联任务] 完成: "
        f"linked={result.linked_count}, "
        f"already={result.already_count}, "
        f"conflict={result.conflict_count}, "
        f"unmatched={result.unmatched_count}"
    )

    return result


async def link_single_wecom_user(
    wecom_userid: str,
    user_id: str,
) -> Dict[str, Any]:
    """
    管理员手动指定单条 WeComUser ↔ Forge user 的关联

    Args:
        wecom_userid: 企业微信用户 userid
        user_id: Forge 用户 ID

    Returns:
        关联结果字典
    """
    with Session(engine) as session:
        # 验证 WeComUser 存在
        wecom_user = session.exec(
            select(WeComUser).where(WeComUser.userid == wecom_userid)
        ).first()

        if not wecom_user:
            return {
                "wecom_userid": wecom_userid,
                "status": "error",
                "reason": "WeComUser not found",
            }

        # 检查是否已有关联
        existing = session.exec(
            select(WeComUserLink).where(
                WeComUserLink.wecom_user_id == wecom_userid,
                WeComUserLink.is_active == True,
            )
        ).first()

        if existing:
            return {
                "wecom_userid": wecom_userid,
                "user_id": user_id,
                "status": LinkResultStatus.ALREADY,
                "reason": f"已有关联: {existing.id}",
                "existing_link_id": existing.id,
            }

        # 写入新关联
        now = datetime.now()
        link_id = str(uuid.uuid4())
        link = WeComUserLink(
            id=link_id,
            wecom_user_id=wecom_userid,
            user_id=user_id,
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        session.add(link)
        session.commit()

        logger.info(
            f"[手动关联] wecom_userid={wecom_userid} → "
            f"user_id={user_id}, link_id={link_id}"
        )

        return {
            "wecom_userid": wecom_userid,
            "user_id": user_id,
            "status": LinkResultStatus.LINKED,
            "link_id": link_id,
            "method": "manual",
        }


async def unlink_wecom_user(wecom_userid: str) -> Dict[str, Any]:
    """
    解除 WeComUser 的关联（标记为 is_active=False）

    Args:
        wecom_userid: 企业微信用户 userid

    Returns:
        操作结果字典
    """
    with Session(engine) as session:
        link = session.exec(
            select(WeComUserLink).where(
                WeComUserLink.wecom_user_id == wecom_userid,
                WeComUserLink.is_active == True,
            )
        ).first()

        if not link:
            return {
                "wecom_userid": wecom_userid,
                "status": "not_found",
                "reason": "未找到关联",
            }

        link.is_active = False
        link.updated_at = datetime.now()
        session.add(link)
        session.commit()

        logger.info(f"[解除关联] wecom_userid={wecom_userid}, link_id={link.id}")

        return {
            "wecom_userid": wecom_userid,
            "link_id": link.id,
            "status": "unlinked",
        }


async def preview_link_results() -> Dict[str, Any]:
    """
    干运行（dry-run）: 预览关联结果，不写入数据库

    Returns:
        LinkBatchResult 字典（未提交到数据库）
    """
    result = LinkBatchResult()

    with Session(engine) as session:
        wecom_users = session.exec(
            select(WeComUser).where(WeComUser.enable == 1)
        ).all()
        result.total_wecom_users = len(wecom_users)

        logger.info(f"[预览] 开始处理 {len(wecom_users)} 个企业微信用户")

        forge_users_by_mobile, forge_users_by_email, forge_users_by_name = (
            _load_forge_users_indexes()
        )

        for wecom_user in wecom_users:
            existing = session.exec(
                select(WeComUserLink).where(
                    WeComUserLink.wecom_user_id == wecom_user.userid,
                    WeComUserLink.is_active == True,
                )
            ).first()

            if existing:
                result.already_count += 1
                result.details.append({
                    "wecom_userid": wecom_user.userid,
                    "wecom_name": wecom_user.name,
                    "status": LinkResultStatus.ALREADY,
                    "reason": "已有关联",
                })
                continue

            forge_id, method, status, reason = _match_forge_user(
                wecom_user,
                by_mobile=forge_users_by_mobile,
                by_email=forge_users_by_email,
                by_name=forge_users_by_name,
            )

            if status == LinkResultStatus.LINKED:
                result.linked_count += 1
            elif status == LinkResultStatus.CONFLICT:
                result.conflict_count += 1
            elif status == LinkResultStatus.UNMATCHED:
                result.unmatched_count += 1

            result.details.append({
                "wecom_userid": wecom_user.userid,
                "wecom_name": wecom_user.name,
                "wecom_mobile": wecom_user.mobile if wecom_user.hide_mobile == 0 else "***",
                "wecom_email": wecom_user.email,
                "user_id": forge_id,
                "status": status,
                "method": method,
                "reason": reason,
            })

    logger.info(
        f"[预览] 完成（不写入）: "
        f"linked={result.linked_count}, "
        f"already={result.already_count}, "
        f"conflict={result.conflict_count}, "
        f"unmatched={result.unmatched_count}"
    )

    return result.to_dict()


# ======================== 私有函数 ========================

def _load_forge_users_indexes() -> Tuple[Dict, Dict, Dict]:
    """
    原生 SQL 加载 Forge users 并构建三个索引字典

    Returns:
        (by_mobile, by_email, by_name) 三个索引字典
    """
    by_mobile: Dict[str, List[str]] = {}
    by_email: Dict[str, List[str]] = {}
    by_name: Dict[str, List[str]] = {}

    # 原生SQL查询，不注册SQLModel，避免污染 create_all
    with Session(engine) as session:
        rows = session.exec(
            text("SELECT id, name, email, phone FROM users WHERE is_active = true")
        ).all()

        for row in rows:
            user_id, name, email, phone = row[0], row[1], row[2], row[3]

            if phone and phone.strip():
                by_mobile.setdefault(phone, []).append(user_id)

            if email and email.strip():
                by_email.setdefault(email, []).append(user_id)

            if name and name.strip():
                by_name.setdefault(name, []).append(user_id)

    logger.debug(
        f"[索引构建] Forge users: "
        f"phone={len(by_mobile)}, email={len(by_email)}, name={len(by_name)}"
    )

    return by_mobile, by_email, by_name


def _match_forge_user(
    wecom_user: WeComUser,
    by_mobile: Dict[str, List[str]],
    by_email: Dict[str, List[str]],
    by_name: Dict[str, List[str]],
) -> Tuple[Optional[str], Optional[str], LinkResultStatus, str]:
    """
    三级降级匹配策略: phone → email → name

    Returns:
        (forge_user_id, match_method, status, reason)
    """
    # 策略1: 手机号匹配（hide_mobile=1 时跳过）
    if wecom_user.mobile and wecom_user.mobile.strip() and wecom_user.hide_mobile == 0:
        candidates = by_mobile.get(wecom_user.mobile, [])
        if len(candidates) == 1:
            return (candidates[0], "phone", LinkResultStatus.LINKED, f"手机号唯一匹配: {wecom_user.mobile}")
        elif len(candidates) > 1:
            return (None, "phone", LinkResultStatus.CONFLICT, f"手机号重复: {wecom_user.mobile} 有 {len(candidates)} 个候选")

    # 策略2: 邮箱匹配
    if wecom_user.email and wecom_user.email.strip():
        candidates = by_email.get(wecom_user.email, [])
        if len(candidates) == 1:
            return (candidates[0], "email", LinkResultStatus.LINKED, f"邮箱唯一匹配: {wecom_user.email}")
        elif len(candidates) > 1:
            return (None, "email", LinkResultStatus.CONFLICT, f"邮箱重复: {wecom_user.email} 有 {len(candidates)} 个候选")

    # 策略3: 中文名匹配（重名则 conflict，不写入）
    if wecom_user.name and wecom_user.name.strip():
        candidates = by_name.get(wecom_user.name, [])
        if len(candidates) == 1:
            return (candidates[0], "name", LinkResultStatus.LINKED, f"中文名唯一匹配: {wecom_user.name}")
        elif len(candidates) > 1:
            return (None, "name", LinkResultStatus.CONFLICT, f"中文名重名: {wecom_user.name} 有 {len(candidates)} 个候选")

    return (None, None, LinkResultStatus.UNMATCHED, "无任何字段匹配到Forge用户")


def _link_single_wecom_user_internal(
    wecom_user: WeComUser,
    force: bool,
    session: Session,
    by_mobile: Dict[str, List[str]],
    by_email: Dict[str, List[str]],
    by_name: Dict[str, List[str]],
) -> Dict[str, Any]:
    """
    内部: 关联单个 WeComUser，复用外层事务 session

    Args:
        wecom_user: 企业微信用户对象
        force: 是否强制覆盖已有关联
        session: 外层 Session（不在此提交）
        by_mobile/by_email/by_name: 索引字典

    Returns:
        关联结果字典
    """
    wecom_userid = wecom_user.userid

    existing = session.exec(
        select(WeComUserLink).where(
            WeComUserLink.wecom_user_id == wecom_userid,
            WeComUserLink.is_active == True,
        )
    ).first()

    if existing and not force:
        return {
            "wecom_userid": wecom_userid,
            "wecom_name": wecom_user.name,
            "status": LinkResultStatus.ALREADY,
            "reason": f"已有关联: {existing.id}",
            "existing_link_id": existing.id,
        }

    forge_id, method, status, reason = _match_forge_user(
        wecom_user, by_mobile=by_mobile, by_email=by_email, by_name=by_name
    )

    result_dict: Dict[str, Any] = {
        "wecom_userid": wecom_userid,
        "wecom_name": wecom_user.name,
        "user_id": None,
        "status": status,
        "method": method,
        "reason": reason,
    }

    if status == LinkResultStatus.LINKED and forge_id:
        if existing and force:
            existing.is_active = False
            session.add(existing)

        now = datetime.now()
        link_id = str(uuid.uuid4())
        link = WeComUserLink(
            id=link_id,
            wecom_user_id=wecom_userid,
            user_id=forge_id,
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        session.add(link)
        result_dict["user_id"] = forge_id
        result_dict["link_id"] = link_id

        logger.info(f"[自动关联] {wecom_userid} → {forge_id} (method={method})")

    return result_dict
