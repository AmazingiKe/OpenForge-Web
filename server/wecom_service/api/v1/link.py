"""
[职责] WeComUser ↔ Forge User 身份关联专用端点
[场景] 自动批量关联、手动单条指定、干运行预览、解除关联
"""

from fastapi import APIRouter, Query

from ...services.link_service import (
    link_all_wecom_users,
    link_single_wecom_user,
    unlink_wecom_user,
    preview_link_results,
)

router = APIRouter()


@router.post("/auto")
async def link_all_wecom_users_auto(
    force: bool = Query(False, description="是否强制覆盖已有的ACTIVE关联"),
):
    """
    批量自动关联所有 WeComUser 到 Forge users

    三级降级策略:
    1. 手机号 (phone ↔ mobile, 考虑hide_mobile)
    2. 邮箱 (email ↔ email)
    3. 中文名 (name ↔ name, 仅唯一匹配时写入)

    返回统计结果：linked / already / conflict / unmatched
    """
    result = await link_all_wecom_users(force=force)
    return {
        "success": True,
        "message": "批量自动关联完成",
        "data": result.to_dict(),
    }


@router.post("/manual")
async def link_single_wecom_user_manual(
    wecom_userid: str = Query(..., description="企业微信用户userid"),
    user_id: str = Query(..., description="Forge 用户ID"),
):
    """
    管理员手动指定单条 WeComUser ↔ Forge user 的关联

    用途: 当自动匹配失败或产生 conflict 时，由管理员手动补齐
    """
    result = await link_single_wecom_user(
        wecom_userid=wecom_userid,
        user_id=user_id,
    )
    return {
        "success": result.get("status") != "error",
        "message": result.get("reason", ""),
        "data": result,
    }


@router.delete("/{wecom_userid}")
async def unlink_wecom_user_endpoint(wecom_userid: str):
    """
    解除 WeComUser 的关联，将状态标记为 UNLINKED

    用途: 员工离职或需要解除身份关联
    """
    result = await unlink_wecom_user(wecom_userid=wecom_userid)
    return {
        "success": result.get("status") != "not_found",
        "message": result.get("reason", ""),
        "data": result,
    }


@router.get("/preview")
async def preview_link_results_endpoint():
    """
    干运行（dry-run）: 预览关联结果，不写入数据库

    用途: 在执行 /link/auto 前，先验证匹配准确率，确认无误后再执行
    返回详细的匹配结果列表
    """
    result = await preview_link_results()
    return {
        "success": True,
        "message": "干运行完成，结果未写入数据库",
        "data": result,
    }
