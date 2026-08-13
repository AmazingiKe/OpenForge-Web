"""
[职责] 企业微信组织架构相关端点
[场景] 部门、成员、成员详情查询，统一走代理访问企业微信
[约定] POST 入参为 params（Query），自动组装为请求 body 的 data 转发企微
"""

from typing import Optional

from fastapi import APIRouter, Query

from ...services.wecom.departments import (
    convert_userid_to_openid as convert_userid_to_openid_service,
    fetch_department_detail as fetch_department_detail_service,
    fetch_department_members as fetch_department_members_service,
    fetch_department_members_detail as fetch_department_members_detail_service,
    fetch_department_simplelist as fetch_department_simplelist_service,
    fetch_departments as fetch_departments_service,
    fetch_user_detail as fetch_user_detail_service,
    fetch_user_list_id as fetch_user_list_id_service,
)

router = APIRouter()


def _format_wecom_result(result: dict):
    if result.get("errcode") != 0:
        return {"success": False, "message": result.get("errmsg"), "data": None}
    return {"success": True, "data": result}


# 获取部门列表
@router.get("/")
async def get_departments(id: Optional[int] = Query(None, description="部门ID")):
    """获取部门列表"""
    result = await fetch_departments_service(department_id=id)
    return _format_wecom_result(result)


@router.get("/simplelist")
async def get_department_simplelist(
    id: Optional[int] = Query(None, description="部门ID，不传则拉取全量组织架构"),
):
    """获取子部门ID列表（递归）"""
    result = await fetch_department_simplelist_service(department_id=id)
    return _format_wecom_result(result)


@router.get("/{department_id}")
async def get_department_detail(department_id: int):
    """获取单个部门详情"""
    result = await fetch_department_detail_service(department_id=department_id)
    return _format_wecom_result(result)


# 获取部门成员（简要）
@router.get("/{department_id}/members")
async def get_department_members(
    department_id: int,
    fetch_child: bool = Query(False, description="是否递归获取子部门成员"),
):
    """获取部门成员（简要）"""
    result = await fetch_department_members_service(
        department_id=department_id,
        fetch_child=fetch_child,
    )
    return _format_wecom_result(result)


# 获取部门成员详情
@router.get("/{department_id}/members/detail")
async def get_department_members_detail(
    department_id: int,
    fetch_child: bool = Query(False, description="是否递归获取子部门成员"),
):
    """获取部门成员详情"""
    result = await fetch_department_members_detail_service(
        department_id=department_id,
        fetch_child=fetch_child,
    )
    return _format_wecom_result(result)


@router.get("/users/{userid}")
async def get_user_detail(userid: str):
    """读取单个成员详情"""
    result = await fetch_user_detail_service(userid=userid)
    return _format_wecom_result(result)


@router.post("/users/convert-to-openid")
async def convert_userid_to_openid(userid: str = Query(..., description="成员 userid")):
    """userid 转 openid（企业支付场景）。params: userid → body.data"""
    result = await convert_userid_to_openid_service(userid=userid)
    return _format_wecom_result(result)


@router.post("/users/list-id")
async def get_user_list_id(
    cursor: str = Query("", description="分页游标，首次不填"),
    limit: int = Query(10000, ge=1, le=10000, description="分页大小"),
):
    """获取成员ID列表（userid 与 department 关系）。params 自动转为 body.data"""
    result = await fetch_user_list_id_service(cursor=cursor, limit=limit)
    return _format_wecom_result(result)
