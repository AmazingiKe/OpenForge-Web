import json
import logging
from typing import Any, Dict, List, Optional, Tuple

from .client import call_wecom_api

logger = logging.getLogger("wecom_service.services.wecom.approvals")

# 统一的审批列表接口路径, 便于复用与修改
APPROVAL_LIST_ENDPOINT = "/cgi-bin/oa/getapprovalinfo"


async def fetch_user_vacation_quota(userid: str) -> Dict[str, Any]:
    """
    获取某个成员的假期余额信息。
    """
    return await call_wecom_api(
        endpoint="/cgi-bin/oa/vacation/getuservacationquota",
        method="POST",
        data={"userid": userid},
    )


async def fetch_approval_template_detail(template_id: str) -> Dict[str, Any]:
    """
    获取审批模板详情。
    """
    return await call_wecom_api(
        endpoint="/cgi-bin/oa/gettemplatedetail",
        method="POST",
        data={"template_id": template_id},
    )


async def fetch_approval_list(
    starttime: int,
    endtime: int,
    new_cursor: str = "",
    size: int = 100,
    filters: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    调用企业微信审批列表接口(单页)。由调用方自行处理分页。

    - `starttime` / `endtime`: 时间区间, 秒级时间戳
    - `new_cursor`: 分页游标
    - `size`: 每页条数
    - `filters`: 过滤条件, 结构与企微文档保持一致
    """
    data: Dict[str, Any] = {
        "starttime": starttime,
        "endtime": endtime,
        "new_cursor": new_cursor,
        "size": size,
    }
    if filters:
        data["filters"] = filters
    return await call_wecom_api(
        endpoint=APPROVAL_LIST_ENDPOINT,
        method="POST",
        data=data,
    )


async def fetch_approval_detail(sp_no: str) -> Dict[str, Any]:
    """
    根据审批单号获取审批详情。
    """
    return await call_wecom_api(
        endpoint="/cgi-bin/oa/getapprovaldetail",
        method="POST",
        data={"sp_no": sp_no},
    )


async def fetch_corp_vacation_config() -> Dict[str, Any]:
    """
    获取企业级假期配置。
    """
    return await call_wecom_api(
        endpoint="/cgi-bin/oa/vacation/getcorpconf",
        method="GET",
    )


async def fetch_approval_sp_no_list_all(
    *,
    starttime: int,
    endtime: int,
    size: int = 100,
    filters: Optional[str] = None,
    max_items: int = 5000,
) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]]]:
    """
    自动分页获取审批单号列表(仅 sp_no 维度), 做好去重与数量截断。

    返回:
    - (error_result, None): 企微/代理返回 `errcode != 0` 的原始结果
    - (None, data): data = {"sp_no_list": [...], "total": int, "truncated": bool}

    适用场景:
    - 批量同步审批详情: 先拿到所有 sp_no, 再逐个调用详情接口
    - 日志/报表任务, 需要遍历某个时间段所有审批单
    """
    cursor = ""
    sp_no_list_all = []
    truncated = False
    # 记录已经出现过的 cursor, 防止代理/企微异常导致游标循环
    seen_cursors = set()

    parsed_filters = None
    if filters:
        parsed_filters = json.loads(filters)

    while True:
        if cursor in seen_cursors:
            logger.warning("审批分页游标重复 %s", cursor)
            break
        seen_cursors.add(cursor)

        payload = {
            "starttime": starttime,
            "endtime": endtime,
            "new_cursor": cursor,
            "size": size,
        }
        if parsed_filters is not None:
            payload["filters"] = parsed_filters

        result = await call_wecom_api(
            endpoint=APPROVAL_LIST_ENDPOINT,
            method="POST",
            data=payload,
        )
        if result.get("errcode") != 0:
            # 一旦接口报错, 直接把错误结果返回给调用方, 由上层决定是否重试
            return result, None

        page_list = result.get("sp_no_list", []) or []
        sp_no_list_all.extend(page_list)

        # 全局数量超过上限时, 提前截断, 避免单任务数据量过大
        if len(sp_no_list_all) >= max_items:
            sp_no_list_all = sp_no_list_all[:max_items]
            truncated = True
            break

        # 无下一页游标, 结束循环
        if "new_next_cursor" not in result:
            break
        next_cursor = result.get("new_next_cursor") or ""
        if not next_cursor:
            break
        cursor = next_cursor

    # 去重, 保证 sp_no 不重复
    sp_no_list_all = list(dict.fromkeys(sp_no_list_all))
    if len(sp_no_list_all) > max_items:
        sp_no_list_all = sp_no_list_all[:max_items]
        truncated = True

    return None, {
        "sp_no_list": sp_no_list_all,
        "total": len(sp_no_list_all),
        "truncated": truncated,
    }
