"""
[职责] 企业微信审批与假期相关端点
[场景] 审批详情/列表与假期配置查询，统一走代理访问企业微信；以及本地 DB 时间线查询
[约定] 接口入参为 params（Query），自动组装为请求 body 的 data 转发企微
"""

import json
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Query
from sqlmodel import Session, select

from ...core.database import engine
from ...core.models import WeComApprovalDetail, WeComUser, WeComUserLink
from ...services.wecom.approvals import (
    fetch_approval_detail,
    fetch_approval_list,
    fetch_approval_sp_no_list_all,
    fetch_approval_template_detail,
    fetch_corp_vacation_config,
    fetch_user_vacation_quota,
)

router = APIRouter()

APPROVAL_FILTERS_DESCRIPTION = (
    '筛选条件 JSON，如 [{"key":"template_id","value":"xxx"}]\n\n'
    "└ key\t否\t筛选类型，包括：\n"
    "template_id - 模板类型/模板id；\n"
    "creator - 申请人；\n"
    "department - 审批单提单者所在部门；\n"
    "sp_status - 审批状态;\n"
    "record_type - 审批单类型属性，1-请假；2-打卡补卡；3-出差；4-外出；5-加班； 6- 调班；7-会议室预定；8-退款审批；9-红包报销审批\n\n"
    "注意:\n"
    "1、仅“部门”支持同时配置多个筛选条件。\n"
    "2、不同类型的筛选条件之间为“与”的关系，同类型筛选条件之间为“或”的关系\n"
    "3、record_type筛选类型仅支持2021/05/31以后新提交的审批单，历史单不支持表单类型属性过滤\n"
    "└ value\t否\t筛选值，对应为：template_id-模板id；creator-申请人userid ；department-所在部门id；"
    "sp_status-审批单状态（1-审批中；2-已通过；3-已驳回；4-已撤销；6-通过后撤销；7-已删除；10-已支付）"
)


def _format_wecom_result(result: dict, success_data=None):
    if result.get("errcode") != 0:
        return {"success": False, "message": result.get("errmsg"), "data": None}
    return {"success": True, "data": result if success_data is None else success_data}


@router.post("/user-quota", tags=["假期"])
async def get_user_vacation_quota(userid: str = Query(..., description="成员 userid")):
    """获取成员调休时间。params: userid → body.data"""
    result = await fetch_user_vacation_quota(userid=userid)
    return _format_wecom_result(result, success_data=result.get("lists"))


@router.post("/template-detail", tags=["审批"])
async def get_approval_template_detail(
    template_id: str = Query(..., description="审批模板 ID"),
):
    """获取审批模板详情。params: template_id → body.data"""
    result = await fetch_approval_template_detail(template_id=template_id)
    return _format_wecom_result(result)


@router.post("/list", tags=["审批"])
async def get_approval_list(
    starttime: int = Query(..., description="开始时间戳"),
    endtime: int = Query(..., description="结束时间戳"),
    new_cursor: str = Query("", description="分页游标"),
    size: int = Query(100, description="每页条数"),
    filters: Optional[str] = Query(
        None,
        description=APPROVAL_FILTERS_DESCRIPTION,
    ),
):
    """批量获取审批单号。params 自动转为 body.data"""
    parsed_filters = None
    if filters:
        parsed_filters = json.loads(filters)

    result = await fetch_approval_list(
        starttime=starttime,
        endtime=endtime,
        new_cursor=new_cursor,
        size=size,
        filters=parsed_filters,
    )
    return _format_wecom_result(result)


@router.post("/list-all", tags=["审批"])
async def get_approval_list_all(
    starttime: int = Query(..., description="开始时间戳"),
    endtime: int = Query(..., description="结束时间戳"),
    size: int = Query(100, description="每页条数"),
    filters: Optional[str] = Query(None, description=APPROVAL_FILTERS_DESCRIPTION),
    max_items: int = Query(
        5000, ge=1, description="最多返回审批单号数量，防止时间范围过大"
    ),
):
    """自动分页获取审批单号列表（业务逻辑在 services 层实现）。"""
    if filters:
        try:
            json.loads(filters)
        except Exception:
            return {
                "success": False,
                "message": "filters 不是合法的 JSON",
                "data": None,
            }

    error_result, data = await fetch_approval_sp_no_list_all(
        starttime=starttime,
        endtime=endtime,
        size=size,
        filters=filters,
        max_items=max_items,
    )
    if error_result is not None:
        return _format_wecom_result(error_result)

    return {"success": True, "data": data}


@router.post("/detail", tags=["审批"])
async def get_approval_detail(sp_no: str = Query(..., description="审批单编号")):
    """获取审批申请详情。params: sp_no → body.data"""
    result = await fetch_approval_detail(sp_no=sp_no)
    return _format_wecom_result(result)


@router.get("/corp-config", tags=["假期"])
async def get_corp_vacation_config():
    """获取企业假期管理配置"""
    result = await fetch_corp_vacation_config()
    return _format_wecom_result(result)


@router.get("/timeline", tags=["审批时间线"])
def get_approvals_timeline(
    start_date: date = Query(..., description="查询开始日期（含），格式 YYYY-MM-DD"),
    end_date: date = Query(..., description="查询结束日期（含），格式 YYYY-MM-DD"),
    sp_types: str = Query(
        "1,3,4,5,6", description="审批类型列表，逗号分隔，如 1,3,4,5,6"
    ),
    sp_status: int = Query(2, description="审批状态：1=审批中 2=通过 3=驳回 4=撤销"),
):
    """
    查询本地 DB 中的审批记录，供时间线展示。

    返回字段含 forge_user_id（来自 wecom_user_links 关联），
    供 Forge API 层直接使用，无需二次查询。
    """
    try:
        type_ids = [int(t.strip()) for t in sp_types.split(",") if t.strip()]
    except ValueError:
        return {
            "success": False,
            "message": "sp_types 格式非法，应为逗号分隔整数",
            "data": [],
        }

    # 转换为 datetime（含当天结束时间）
    range_start = datetime.combine(start_date, datetime.min.time())
    range_end = datetime.combine(end_date, datetime.max.time())

    with Session(engine) as session:
        # 查询审批记录
        stmt = (
            select(WeComApprovalDetail)
            .where(
                WeComApprovalDetail.sp_type.in_(type_ids),
                WeComApprovalDetail.sp_status == sp_status,
                # 以 start_time 为主过滤；start_time 为 null 时降级用 apply_time
                (
                    (WeComApprovalDetail.start_time >= range_start)
                    | (
                        (WeComApprovalDetail.start_time == None)
                        & (WeComApprovalDetail.apply_time >= range_start)
                        & (WeComApprovalDetail.apply_time <= range_end)
                    )
                ),
            )
            .order_by(WeComApprovalDetail.apply_time.desc())
        )
        records: List[WeComApprovalDetail] = list(session.exec(stmt).all())

        # 批量查 wecom_user_links，构建 wecom_userid → forge_user_id 映射
        userids = list({r.userid for r in records})
        link_map: Dict[str, str] = {}
        if userids:
            links = session.exec(
                select(WeComUserLink)
                .join(WeComUser, WeComUserLink.wecom_user_id == WeComUser.userid)
                .where(
                    WeComUserLink.wecom_user_id.in_(userids),
                    WeComUserLink.is_active == True,
                    WeComUser.status == 1,    # 仅在职人员
                    WeComUser.enable == 1,    # 仅启用状态
                )
            ).all()
            for lnk in links:
                link_map[lnk.wecom_user_id] = lnk.user_id

    # 组装响应：start_time / end_time 无值时 fallback 到 apply_time
    items: List[Dict[str, Any]] = []
    for r in records:
        effective_start = r.start_time or r.apply_time
        effective_end = r.end_time or r.apply_time
        items.append(
            {
                "sp_no": r.sp_no,
                "userid": r.userid,
                "forge_user_id": link_map.get(r.userid),
                "sp_type": r.sp_type,
                "sp_name": r.sp_name,
                "sp_status": r.sp_status,
                "apply_time": r.apply_time.isoformat() if r.apply_time else None,
                "start_time": effective_start.isoformat() if effective_start else None,
                "end_time": effective_end.isoformat() if effective_end else None,
            }
        )

    return {"success": True, "data": items, "total": len(items)}
