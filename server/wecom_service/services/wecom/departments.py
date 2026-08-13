from typing import Any, Dict, Optional

from ...core.models import SecretKey
from .client import call_wecom_api


async def fetch_single_department(
    department_id: int,
    secret_key: SecretKey = SecretKey.WECHAT_AGENT_SECRET,
) -> Dict[str, Any]:
    """
    获取指定部门及其子部门列表。
    """
    params = {"id": department_id}
    return await call_wecom_api(
        endpoint="/cgi-bin/department/list",
        method="GET",
        params=params,
        secret_key=secret_key,
    )


async def fetch_all_departments(
    secret_key: SecretKey = SecretKey.WECHAT_AGENT_SECRET,
) -> Dict[str, Any]:
    """
    获取当前可见范围内的全量部门列表。
    """
    return await call_wecom_api(
        endpoint="/cgi-bin/department/list",
        method="GET",
        params={},
        secret_key=secret_key,
    )


async def fetch_departments(
    department_id: Optional[int] = None,
    secret_key: SecretKey = SecretKey.WECHAT_AGENT_SECRET,
) -> Dict[str, Any]:
    """
    兼容入口:

    - 传入 department_id: 获取指定部门及其子部门
    - 不传 department_id: 获取全量部门
    """
    if department_id is None:
        return await fetch_all_departments(secret_key=secret_key)
    return await fetch_single_department(
        department_id=department_id,
        secret_key=secret_key,
    )


async def fetch_department_simplelist(
    department_id: Optional[int] = None,
    secret_key: SecretKey = SecretKey.WECHAT_AGENT_SECRET,
) -> Dict[str, Any]:
    """
    获取精简版的部门列表。

    - 字段更少, 适合只关心 id/父子关系 等简单场景
    """
    params = {"id": department_id} if department_id is not None else {}
    return await call_wecom_api(
        endpoint="/cgi-bin/department/simplelist",
        method="GET",
        params=params,
        secret_key=secret_key,
    )


async def fetch_department_detail(
    department_id: int,
    secret_key: SecretKey = SecretKey.WECHAT_AGENT_SECRET,
) -> Dict[str, Any]:
    """
    获取单个部门详情。
    """
    return await call_wecom_api(
        endpoint="/cgi-bin/department/get",
        method="GET",
        params={"id": department_id},
        secret_key=secret_key,
    )


async def fetch_department_members(
    department_id: int,
    fetch_child: bool = False,
    secret_key: SecretKey = SecretKey.WECHAT_AGENT_SECRET,
) -> Dict[str, Any]:
    """
    获取部门成员(精简字段版)。

    - `fetch_child=False`: 仅当前部门
    - `fetch_child=True`: 包含所有子部门成员
    """
    params = {
        "department_id": department_id,
        "fetch_child": 1 if fetch_child else 0,
    }
    return await call_wecom_api(
        endpoint="/cgi-bin/user/simplelist",
        method="GET",
        params=params,
        secret_key=secret_key,
    )


async def fetch_department_members_detail(
    department_id: int,
    fetch_child: bool = False,
    secret_key: SecretKey = SecretKey.WECHAT_AGENT_SECRET,
) -> Dict[str, Any]:
    """
    获取部门成员(完整详情版)。通常用在同步到本地员工表等场景。
    """
    params = {
        "department_id": department_id,
        "fetch_child": 1 if fetch_child else 0,
    }
    return await call_wecom_api(
        endpoint="/cgi-bin/user/list",
        method="GET",
        params=params,
        secret_key=secret_key,
    )


async def fetch_user_detail(
    userid: str,
    secret_key: SecretKey = SecretKey.WECHAT_AGENT_SECRET,
) -> Dict[str, Any]:
    """
    根据企业微信 `userid` 获取单个成员详情。
    """
    return await call_wecom_api(
        endpoint="/cgi-bin/user/get",
        method="GET",
        params={"userid": userid},
        secret_key=secret_key,
    )


async def convert_userid_to_openid(
    userid: str,
    secret_key: SecretKey = SecretKey.WECHAT_AGENT_SECRET,
) -> Dict[str, Any]:
    """
    将企业微信 `userid` 转换为开放平台 `openid`。

    - 适用于需要跟第三方开放平台打通账号的场景
    """
    return await call_wecom_api(
        endpoint="/cgi-bin/user/convert_to_openid",
        method="POST",
        data={"userid": userid},
        secret_key=secret_key,
    )


async def fetch_user_list_id(
    cursor: str = "",
    limit: int = 10000,
    secret_key: SecretKey = SecretKey.WECHAT_ADDRESS_BOOK_SECRET,
) -> Dict[str, Any]:
    """
    通过游标方式批量拉取成员 userid 列表。

    - 适合做全量或增量同步, 再根据 userid 批量拉详情
    - 由调用方维护分页游标与循环逻辑
    """
    data: Dict[str, Any] = {"limit": limit}
    if cursor:
        data["cursor"] = cursor
    return await call_wecom_api(
        endpoint="/cgi-bin/user/list_id",
        method="POST",
        data=data,
        secret_key=secret_key,
    )
