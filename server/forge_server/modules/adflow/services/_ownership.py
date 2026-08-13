# Forge AdFlow Module - Ownership 校验 (v4: 收敛到 authz.ensure_can)
#
# 职责: 行级 ownership 守卫 — 按 ADFLOW.EDIT 的 scope 判定 (ALL=任何人的 / OWN=仅自己的)
# 场景: PATCH / DELETE / GET-detail 等需要"具体一条记录"的接口前置校验
# 可替换性:
#   - 判定逻辑唯一住所 = auth/authz.can, 本文件只做"查实体 + 透传 owner_id"
#   - 迁移到 forge 主表后, 改读 forge.Project.owner_id 即可下线本文件
#
# v4 语义变化 (相对 v3): 旧版 "owner 即放行 (可不持码)" → 新版 "必须持 ADFLOW.EDIT,
# scope=OWN 时仅 owner 放行". 谁能改自己的/任何人的, 全部由权限矩阵控制, 不再硬编码.

from fastapi import HTTPException
from sqlmodel import Session

from forge_server.modules.adflow.models import AdFlowMarker, AdFlowProject, AdFlowTask
from forge_server.modules.auth.authz import ensure_can
from forge_server.modules.auth.constants import PERM_ADFLOW_EDIT
from forge_server.modules.organization.models import User

# 统一 403 文案, 不向调用方泄漏"是否存在"信息
_FORBID_DETAIL = "无权操作他人的 AdFlow 项目资源"


def ensure_project_access(
    session: Session, user: User, project_id: str
) -> AdFlowProject:
    """校验当前用户对该项目的访问权; 返回 project 对象供调用方复用避免二次查"""
    project = session.get(AdFlowProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="项目未找到")
    ensure_can(
        session, user, PERM_ADFLOW_EDIT,
        owner_id=project.owner_user_id, detail=_FORBID_DETAIL,
    )
    return project


def ensure_task_access(
    session: Session, user: User, task_id: str
) -> AdFlowTask:
    """校验当前用户对该任务的访问权 (透传到任务所属项目的 owner 判定)"""
    task = session.get(AdFlowTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="任务未找到")
    ensure_project_access(session, user, task.project_id)
    return task


def ensure_marker_access(
    session: Session, user: User, marker_id: str
) -> AdFlowMarker:
    """校验当前用户对该标记的访问权 (透传到标记所属项目的 owner 判定)"""
    marker = session.get(AdFlowMarker, marker_id)
    if not marker:
        raise HTTPException(status_code=404, detail="标记未找到")
    ensure_project_access(session, user, marker.project_id)
    return marker
