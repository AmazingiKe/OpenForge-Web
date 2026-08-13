"""
企业微信组织/成员同步相关服务。

整体思路:
- 通过企业微信部门/成员接口拉取指定部门及其成员信息
- 对关键字段做规范化与 payload 摘要(hash), 仅在数据发生变化或强制同步时更新本地库
- 记录每一次同步任务到 `WeComSyncTaskLog`, 便于排查同步问题和统计
"""

import hashlib
import json
import logging
import time
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlmodel import Session, select

from ..core.database import engine
from forge_core.log_db import log_engine
from ._task_item import save_task_item
from ..core.models import (
    SecretKey,
    WeComDepartment,
    WeComSyncTaskLog,
    WeComUser,
)
from .wecom.departments import (
    fetch_all_departments,
    fetch_department_members_detail,
    fetch_single_department,
)

logger = logging.getLogger("wecom_service.services.sync_service")

DEPARTMENT_LIST_ENDPOINT = "/cgi-bin/department/list"
USER_LIST_ENDPOINT = "/cgi-bin/user/list"
DEFAULT_ROOT_DEPARTMENT_ID = 1


def _hash_payload(payload: Dict[str, Any]) -> str:
    """
    对 payload 做稳定 JSON 序列化并计算 sha256 摘要。

    - 使用 `sort_keys=True` 保证字段顺序一致, 避免因字典顺序不同导致 hash 不稳定
    - 用于判断一条记录是否发生了“实质字段变更”
    """
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _normalize_parentid(value: Any) -> Any:
    """
    规范化企业微信返回的 parentid:

    - `0` / `"0"` / `""` 视为根节点, 在本地存储为 `None`
    - 其余情况原样返回

    当前阶段父子关系(link)暂未完全依赖, 预留该函数方便后续扩展。
    """
    if value in (0, "0", ""):
        return None
    return value


def _compact_error_detail(errcode: Any, errmsg: Any, params: Dict[str, Any]) -> str:
    """
    将企业微信接口错误信息与调用参数压缩到一个 JSON 字符串中, 方便落库和检索。

    由于 `WeComSyncTaskLog.error_detail` 通常是一个文本字段, 这里统一转成 JSON 字符串,
    既方便人工阅读, 又方便后续用日志分析工具进行搜索。
    """
    detail = {
        "errcode": errcode,
        "errmsg": errmsg,
        "params": params,
    }
    return json.dumps(detail, ensure_ascii=False)


async def sync_department(
    department_id: int,
    fetch_child: bool = True,
    force: bool = False,
) -> Dict[str, Any]:
    """
    兼容旧入口:

    - 当前阶段仅同步部门, `fetch_child` 参数暂不生效
    - 等价于 `sync_single_department(department_id=..., force=...)`
    """
    return await sync_single_department(department_id=department_id, force=force)


async def sync_single_department(
    department_id: int,
    force: bool = False,
) -> Dict[str, Any]:
    """
    同步指定部门的部门信息和成员信息到本地数据库。

    - `department_id`: 要同步的部门 ID(企业微信部门 id)
    - `fetch_child`: 是否递归拉取子部门成员(透传给企业微信接口)
    - `force`: 是否强制更新数据库记录
        - `False` 时, 只有当计算出来的数据 hash 与库中不一致时才会更新
        - `True` 时, 无论 hash 是否变化都会强制写入

    返回统一结构:
    - `success`: 是否整体同步成功
    - `task_id`: 对应的同步任务 ID, 可在 `WeComSyncTaskLog` 中追踪
    - `message`: 人类可读的结果说明
    - `stats`: 统计信息, total/success/failed
    """
    # 为本次同步生成唯一 task_id, 用于在日志和任务表中追踪
    task_id = f"wecom_sync_{uuid.uuid4().hex}"
    start_time = datetime.now()
    # 当前任务涉及到的接口列表, 统一记录到任务表中
    api_str = DEPARTMENT_LIST_ENDPOINT

    with Session(log_engine) as session:
        task_log = WeComSyncTaskLog(
            task_id=task_id,
            start_time=start_time,
            total=0,
            success=0,
            failed=0,
            api_str=api_str,
            retry_count=0,
        )
        session.add(task_log)
        session.commit()

    total_count = 0
    success_count = 0
    failed_count = 0

    try:
        # 记录调用部门接口时的参数, 方便出错回溯
        dept_params = {"id": department_id}
        dept_result = await fetch_single_department(
            department_id=department_id,
            secret_key=SecretKey.WECHAT_AGENT_SECRET,
        )

        meta = dept_result.get("_meta") or {}
        request_meta = meta.get("request") or {}
        response_meta = meta.get("response") or {}
        request_url = (
            request_meta.get("wecom_url")
            or request_meta.get("proxy_url")
            or DEPARTMENT_LIST_ENDPOINT
        )
        request_params_logged = request_meta.get("params") or dept_params
        request_body_logged = request_meta.get("data") or {}
        response_headers_logged = (
            response_meta.get("headers") if isinstance(response_meta, dict) else {}
        )

        # 企业微信接口非 0 即为异常, 直接记录任务失败并返回,
        # 避免后续逻辑在脏数据的基础上继续执行。
        if dept_result.get("errcode") != 0:
            error_summary = "Department sync API failed"
            error_detail = _compact_error_detail(
                dept_result.get("errcode"),
                dept_result.get("errmsg"),
                dept_params,
            )
            _finalize_task(
                task_id=task_id,
                total=total_count,
                success=success_count,
                failed=failed_count + 1,
                error_summary=error_summary,
                error_detail=error_detail,
                request_url=request_url,
                request_params=request_params_logged,
                request_body=request_body_logged,
                response_body=dept_result,
                response_headers=response_headers_logged,
            )
            return {
                "success": False,
                "task_id": task_id,
                "message": dept_result.get("errmsg", "获取部门数据失败"),
                "stats": {"total": total_count, "success": success_count, "failed": failed_count + 1},
            }

        # 企业微信可能返回 `department=None`, 这里统一规范为列表
        department_rows = dept_result.get("department", []) or []
        total_count += len(department_rows)
        success_count, failed_count = _upsert_departments(
            department_rows=department_rows,
            success_count=success_count,
            failed_count=failed_count,
            force=force,
            task_id=task_id,
        )

        _finalize_task(
            task_id=task_id,
            total=total_count,
            success=success_count,
            failed=failed_count,
            error_summary=None,
            error_detail=None,
            request_url=request_url,
            request_params=request_params_logged,
            request_body=request_body_logged,
            response_body=dept_result,
            response_headers=response_headers_logged,
        )
        return {
            "success": True,
            "task_id": task_id,
            "message": "单部门同步完成",
            "stats": {"total": total_count, "success": success_count, "failed": failed_count},
        }
    except Exception as exc:
        # 兜底异常捕获, 防止任务直接因未处理异常而中断且无任何记录。
        logger.error("同步部门异常: %s", exc, exc_info=True)
        _finalize_task(
            task_id=task_id,
            total=total_count,
            success=success_count,
            failed=failed_count + 1,
            error_summary="Department sync crashed",
            error_detail=str(exc),
            request_url=DEPARTMENT_LIST_ENDPOINT,
            request_params=dept_params,
        )
        return {
            "success": False,
            "task_id": task_id,
            "message": f"同步执行异常: {str(exc)}",
            "stats": {"total": total_count, "success": success_count, "failed": failed_count + 1},
        }


async def sync_all_departments(
    force: bool = False,
) -> Dict[str, Any]:
    """
    同步当前可见范围内的全量部门到本地数据库。
    """
    task_id = f"wecom_sync_{uuid.uuid4().hex}"
    start_time = datetime.now()
    api_str = DEPARTMENT_LIST_ENDPOINT

    with Session(log_engine) as session:
        task_log = WeComSyncTaskLog(
            task_id=task_id,
            start_time=start_time,
            total=0,
            success=0,
            failed=0,
            api_str=api_str,
            retry_count=0,
        )
        session.add(task_log)
        session.commit()

    total_count = 0
    success_count = 0
    failed_count = 0

    try:
        dept_params = {}
        dept_result = await fetch_all_departments(
            secret_key=SecretKey.WECHAT_AGENT_SECRET,
        )

        meta = dept_result.get("_meta") or {}
        request_meta = meta.get("request") or {}
        response_meta = meta.get("response") or {}
        request_url = (
            request_meta.get("wecom_url")
            or request_meta.get("proxy_url")
            or DEPARTMENT_LIST_ENDPOINT
        )
        request_params_logged = request_meta.get("params") or dept_params
        request_body_logged = request_meta.get("data") or {}
        response_headers_logged = (
            response_meta.get("headers") if isinstance(response_meta, dict) else {}
        )

        if dept_result.get("errcode") != 0:
            error_summary = "Department full sync API failed"
            error_detail = _compact_error_detail(
                dept_result.get("errcode"),
                dept_result.get("errmsg"),
                dept_params,
            )
            _finalize_task(
                task_id=task_id,
                total=total_count,
                success=success_count,
                failed=failed_count + 1,
                error_summary=error_summary,
                error_detail=error_detail,
                request_url=request_url,
                request_params=request_params_logged,
                request_body=request_body_logged,
                response_body=dept_result,
                response_headers=response_headers_logged,
            )
            return {
                "success": False,
                "task_id": task_id,
                "message": dept_result.get("errmsg", "获取全量部门数据失败"),
                "stats": {"total": total_count, "success": success_count, "failed": failed_count + 1},
            }

        department_rows = dept_result.get("department", []) or []
        total_count += len(department_rows)
        success_count, failed_count = _upsert_departments(
            department_rows=department_rows,
            success_count=success_count,
            failed_count=failed_count,
            force=force,
            task_id=task_id,
        )

        logger.info(
            "全量部门同步完成 共 %d 成功 %d 失败 %d",
            total_count, success_count, failed_count,
        )
        _finalize_task(
            task_id=task_id,
            total=total_count,
            success=success_count,
            failed=failed_count,
            error_summary=None,
            error_detail=None,
            request_url=request_url,
            request_params=request_params_logged,
            request_body=request_body_logged,
            response_body=dept_result,
            response_headers=response_headers_logged,
        )
        return {
            "success": True,
            "task_id": task_id,
            "message": "全量部门同步完成",
            "stats": {"total": total_count, "success": success_count, "failed": failed_count},
        }
    except Exception as exc:
        logger.error("全量同步部门异常: %s", exc, exc_info=True)
        _finalize_task(
            task_id=task_id,
            total=total_count,
            success=success_count,
            failed=failed_count + 1,
            error_summary="Department full sync crashed",
            error_detail=str(exc),
            request_url=DEPARTMENT_LIST_ENDPOINT,
            request_params=dept_params,
        )
        return {
            "success": False,
            "task_id": task_id,
            "message": f"同步执行异常: {str(exc)}",
            "stats": {"total": total_count, "success": success_count, "failed": failed_count + 1},
        }


async def sync_single_department_users(
    department_id: int,
    force: bool = False,
) -> Dict[str, Any]:
    """
    同步指定部门(不递归子部门)的人员详情到本地数据库。
    """
    task_id = f"wecom_sync_{uuid.uuid4().hex}"
    start_time = datetime.now()
    api_str = USER_LIST_ENDPOINT

    with Session(log_engine) as session:
        task_log = WeComSyncTaskLog(
            task_id=task_id,
            start_time=start_time,
            total=0,
            success=0,
            failed=0,
            api_str=api_str,
            retry_count=0,
        )
        session.add(task_log)
        session.commit()

    total_count = 0
    success_count = 0
    failed_count = 0

    try:
        user_params = {"department_id": department_id, "fetch_child": 0}
        user_result = await fetch_department_members_detail(
            department_id=department_id,
            fetch_child=False,
            secret_key=SecretKey.WECHAT_AGENT_SECRET,
        )

        meta = user_result.get("_meta") or {}
        request_meta = meta.get("request") or {}
        response_meta = meta.get("response") or {}
        request_url = (
            request_meta.get("wecom_url")
            or request_meta.get("proxy_url")
            or USER_LIST_ENDPOINT
        )
        request_params_logged = request_meta.get("params") or user_params
        request_body_logged = request_meta.get("data") or {}
        response_headers_logged = (
            response_meta.get("headers") if isinstance(response_meta, dict) else {}
        )

        if user_result.get("errcode") != 0:
            error_summary = "Department users sync API failed"
            error_detail = _compact_error_detail(
                user_result.get("errcode"),
                user_result.get("errmsg"),
                user_params,
            )
            _finalize_task(
                task_id=task_id,
                total=total_count,
                success=success_count,
                failed=failed_count + 1,
                error_summary=error_summary,
                error_detail=error_detail,
                request_url=request_url,
                request_params=request_params_logged,
                request_body=request_body_logged,
                response_body=user_result,
                response_headers=response_headers_logged,
            )
            return {
                "success": False,
                "task_id": task_id,
                "message": user_result.get("errmsg", "获取部门成员失败"),
                "stats": {"total": total_count, "success": success_count, "failed": failed_count + 1},
            }

        user_rows = user_result.get("userlist", []) or []
        total_count += len(user_rows)
        success_count, failed_count = _upsert_users(
            user_rows=user_rows,
            success_count=success_count,
            failed_count=failed_count,
            force=force,
            task_id=task_id,
        )

        _finalize_task(
            task_id=task_id,
            total=total_count,
            success=success_count,
            failed=failed_count,
            error_summary=None,
            error_detail=None,
            request_url=request_url,
            request_params=request_params_logged,
            request_body=request_body_logged,
            response_body=user_result,
            response_headers=response_headers_logged,
        )
        return {
            "success": True,
            "task_id": task_id,
            "message": "单部门人员同步完成",
            "stats": {"total": total_count, "success": success_count, "failed": failed_count},
        }
    except Exception as exc:
        logger.error("单部门人员同步异常: %s", exc, exc_info=True)
        _finalize_task(
            task_id=task_id,
            total=total_count,
            success=success_count,
            failed=failed_count + 1,
            error_summary="Department users sync crashed",
            error_detail=str(exc),
            request_url=USER_LIST_ENDPOINT,
            request_params=user_params,
        )
        return {
            "success": False,
            "task_id": task_id,
            "message": f"同步执行异常: {str(exc)}",
            "stats": {"total": total_count, "success": success_count, "failed": failed_count + 1},
        }


async def sync_all_users(
    force: bool = False,
    root_department_id: int = DEFAULT_ROOT_DEPARTMENT_ID,
) -> Dict[str, Any]:
    """
    同步全量人员到本地数据库。

    策略: 对根部门执行一次 fetch_child=True 的人员详情拉取。
    """
    task_id = f"wecom_sync_{uuid.uuid4().hex}"
    start_time = datetime.now()
    api_str = USER_LIST_ENDPOINT

    with Session(log_engine) as session:
        task_log = WeComSyncTaskLog(
            task_id=task_id,
            start_time=start_time,
            total=0,
            success=0,
            failed=0,
            api_str=api_str,
            retry_count=0,
        )
        session.add(task_log)
        session.commit()

    total_count = 0
    success_count = 0
    failed_count = 0

    try:
        user_params = {"department_id": root_department_id, "fetch_child": 1}
        user_result = await fetch_department_members_detail(
            department_id=root_department_id,
            fetch_child=True,
            secret_key=SecretKey.WECHAT_AGENT_SECRET,
        )

        meta = user_result.get("_meta") or {}
        request_meta = meta.get("request") or {}
        response_meta = meta.get("response") or {}
        request_url = (
            request_meta.get("wecom_url")
            or request_meta.get("proxy_url")
            or USER_LIST_ENDPOINT
        )
        request_params_logged = request_meta.get("params") or user_params
        request_body_logged = request_meta.get("data") or {}
        response_headers_logged = (
            response_meta.get("headers") if isinstance(response_meta, dict) else {}
        )

        if user_result.get("errcode") != 0:
            error_summary = "All users sync API failed"
            error_detail = _compact_error_detail(
                user_result.get("errcode"),
                user_result.get("errmsg"),
                user_params,
            )
            _finalize_task(
                task_id=task_id,
                total=total_count,
                success=success_count,
                failed=failed_count + 1,
                error_summary=error_summary,
                error_detail=error_detail,
                request_url=request_url,
                request_params=request_params_logged,
                request_body=request_body_logged,
                response_body=user_result,
                response_headers=response_headers_logged,
            )
            return {
                "success": False,
                "task_id": task_id,
                "message": user_result.get("errmsg", "获取全量人员失败"),
                "stats": {"total": total_count, "success": success_count, "failed": failed_count + 1},
            }

        user_rows = user_result.get("userlist", []) or []
        total_count += len(user_rows)
        success_count, failed_count = _upsert_users(
            user_rows=user_rows,
            success_count=success_count,
            failed_count=failed_count,
            force=force,
            task_id=task_id,
        )

        logger.info(
            "全量人员同步完成 共 %d 成功 %d 失败 %d",
            total_count, success_count, failed_count,
        )
        _finalize_task(
            task_id=task_id,
            total=total_count,
            success=success_count,
            failed=failed_count,
            error_summary=None,
            error_detail=None,
            request_url=request_url,
            request_params=request_params_logged,
            request_body=request_body_logged,
            response_body=user_result,
            response_headers=response_headers_logged,
        )
        return {
            "success": True,
            "task_id": task_id,
            "message": "全量人员同步完成",
            "stats": {"total": total_count, "success": success_count, "failed": failed_count},
        }
    except Exception as exc:
        logger.error("全量人员同步异常: %s", exc, exc_info=True)
        _finalize_task(
            task_id=task_id,
            total=total_count,
            success=success_count,
            failed=failed_count + 1,
            error_summary="All users sync crashed",
            error_detail=str(exc),
            request_url=USER_LIST_ENDPOINT,
            request_params=user_params,
        )
        return {
            "success": False,
            "task_id": task_id,
            "message": f"同步执行异常: {str(exc)}",
            "stats": {"total": total_count, "success": success_count, "failed": failed_count + 1},
        }


def _upsert_departments(
    department_rows: List[Dict[str, Any]],
    success_count: int,
    failed_count: int,
    force: bool,
    task_id: Optional[str] = None,
) -> Any:
    """
    将企业微信返回的部门列表 upsert 到本地 `WeComDepartment` 表。

    - 使用 `id` 作为唯一键
    - 通过 `_hash_payload` 计算数据 hash, 未发生变化时在非强制模式下直接跳过
    - 失败不中断任务，每条处理完立即流式写 wecom_sync_task_item
    - task_id 为 None 时仅执行 upsert，不写明细（保留向后兼容）
    返回 (success_count, failed_count)
    """
    with Session(engine) as session:
        for row in department_rows:
            dept_id = row.get("id")
            try:
                if dept_id is None:
                    failed_count += 1
                    if task_id:
                        save_task_item(task_id, {"item_id": "", "status": "failed", "error": "missing id"})
                    continue

                parentid = _normalize_parentid(row.get("parentid"))
                payload = {
                    "id": int(dept_id),
                    "name": row.get("name", ""),
                    "parentid": parentid,
                    "order": int(row.get("order", 0)),
                    "department_leader": row.get("department_leader", []) or [],
                }
                payload_hash = _hash_payload(payload)

                existing = session.exec(
                    select(WeComDepartment).where(WeComDepartment.id == payload["id"])
                ).first()

                if existing:
                    # hash 未变化跳过更新，标记为 skipped 便于审计
                    if not force and existing.data_hash == payload_hash:
                        success_count += 1
                        if task_id:
                            save_task_item(task_id, {"item_id": str(dept_id), "status": "skipped"})
                        continue
                    existing.name = payload["name"]
                    existing.parentid = payload["parentid"]
                    existing.order = payload["order"]
                    existing.department_leader = payload["department_leader"]
                    existing.data_hash = payload_hash
                    existing.last_synced_at = datetime.now()
                    session.add(existing)
                    item_status = "updated"
                else:
                    session.add(
                        WeComDepartment(
                            **payload,
                            data_hash=payload_hash,
                            last_synced_at=datetime.now(),
                        )
                    )
                    item_status = "new"
                session.commit()
                success_count += 1
                if task_id:
                    save_task_item(task_id, {"item_id": str(dept_id), "status": item_status})
            except Exception as exc:
                session.rollback()
                failed_count += 1
                if task_id:
                    save_task_item(task_id, {
                        "item_id": str(dept_id) if dept_id is not None else "",
                        "status": "failed",
                        "error": str(exc),
                    })
    return success_count, failed_count


def _upsert_users(
    user_rows: List[Dict[str, Any]],
    success_count: int,
    failed_count: int,
    force: bool,
    task_id: Optional[str] = None,
) -> Any:
    """
    将企业微信返回的用户列表 upsert 到本地 `WeComUser` 表。

    设计要点:
    - 使用 `userid` 作为唯一键
    - 使用 `_hash_payload` 检测字段是否有变化, 与部门逻辑保持一致
    - 大部分字段直接按原样透传, 由上层/下游根据业务需要再做解析
    - 每条处理完立即流式写 wecom_sync_task_item
    - task_id 为 None 时仅执行 upsert，不写明细（保留向后兼容）
    返回 (success_count, failed_count)
    """
    with Session(engine) as session:
        for row in user_rows:
            userid = row.get("userid")
            try:
                if not userid:
                    failed_count += 1
                    if task_id:
                        save_task_item(task_id, {"item_id": "", "status": "failed", "error": "missing userid"})
                    continue

                # 这里构造的 payload 尽量保持与模型字段一一对应, 方便后续直接解包入库。
                payload = {
                    "userid": userid,
                    "name": row.get("name", ""),
                    "department": row.get("department", []) or [],
                    "position": row.get("position", "") or "",
                    "status": int(row.get("status", 1)),
                    "isleader": int(row.get("isleader", 0)),
                    "extattr": row.get("extattr", {}) or {},
                    "english_name": row.get("english_name", "") or "",
                    "email": row.get("email", "") or "",
                    "mobile": row.get("mobile", "") or "",
                    "telephone": row.get("telephone", "") or "",
                    "enable": int(row.get("enable", 1)),
                    "hide_mobile": int(row.get("hide_mobile", 0)),
                    "order": row.get("order", []) or [],
                    "external_profile": row.get("external_profile", {}) or {},
                    "main_department": row.get("main_department"),
                    "alias": row.get("alias", "") or "",
                    "is_leader_in_dept": row.get("is_leader_in_dept", []) or [],
                    "direct_leader": row.get("direct_leader", []) or [],
                }
                payload_hash = _hash_payload(payload)

                existing = session.exec(
                    select(WeComUser).where(WeComUser.userid == payload["userid"])
                ).first()

                if existing:
                    # hash 未变化跳过更新，标记为 skipped 便于审计
                    if not force and existing.data_hash == payload_hash:
                        success_count += 1
                        if task_id:
                            save_task_item(task_id, {"item_id": str(userid), "status": "skipped"})
                        continue
                    for key, value in payload.items():
                        setattr(existing, key, value)
                    existing.data_hash = payload_hash
                    existing.last_synced_at = datetime.now()
                    session.add(existing)
                    item_status = "updated"
                else:
                    session.add(
                        WeComUser(
                            **payload,
                            data_hash=payload_hash,
                            last_synced_at=datetime.now(),
                        )
                    )
                    item_status = "new"
                session.commit()
                success_count += 1
                if task_id:
                    save_task_item(task_id, {"item_id": str(userid), "status": item_status})
            except Exception as exc:
                session.rollback()
                failed_count += 1
                if task_id:
                    save_task_item(task_id, {
                        "item_id": str(userid) if userid else "",
                        "status": "failed",
                        "error": str(exc),
                    })
    return success_count, failed_count


def _finalize_task(
    task_id: str,
    total: int,
    success: int,
    failed: int,
    error_summary: str = None,
    error_detail: str = None,
    request_url: str | None = None,
    request_params: Dict[str, Any] | None = None,
    request_body: Dict[str, Any] | None = None,
    response_body: Dict[str, Any] | None = None,
    response_headers: Dict[str, Any] | None = None,
) -> None:
    """
    根据 task_id 回写/更新一条同步任务记录（只写汇总；明细由 upsert 循环流式落库）。

    - 如果任务记录已经不存在(例如意外被清理), 函数会静默返回, 不再抛出异常
    - 会更新 total/success/failed 统计信息, 以及错误摘要与错误详情
    """
    with Session(log_engine) as session:
        task = session.exec(
            select(WeComSyncTaskLog).where(WeComSyncTaskLog.task_id == task_id)
        ).first()
        if not task:
            return
        task.total = total
        task.success = success
        task.failed = failed
        task.error_summary = error_summary
        task.error_detail = error_detail
        if request_url is not None:
            task.request_url = request_url
        if request_params is not None:
            task.request_params = request_params
        if request_body is not None:
            task.request_body = request_body
        if response_body is not None:
            task.response_body = response_body
        if response_headers is not None:
            task.response_headers = response_headers
        task.end_time = datetime.now()
        session.add(task)
        session.commit()
