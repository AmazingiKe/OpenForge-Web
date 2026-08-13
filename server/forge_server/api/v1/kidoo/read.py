# Kidoo API - 只读查询
# 调用 modules.kidoo 业务，仅 SELECT

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session

from forge_server.modules.kidoo import (
    get_kidoo_session,
    is_configured,
    list_projects,
    get_project,
    get_project_detail,
    list_tasks,
    get_task_detail,
    get_task_assignees,
    list_persons,
    list_processes,
    list_shots,
    list_shot_assets,
    get_shot_preview,
    list_shot_previews,
    list_shot_episodes,
    list_shot_sequences,
    list_project_team,
    list_schedule_process,
    list_schedule_users,
    list_schedule_review,
    list_schedule_review_type,
    list_entities,
    list_assets,
    list_project_assets,
    list_asset_publishes,
    PROJECT_ASSET_TYPES,
    list_asset_types,
    list_versions,
    list_departments,
    list_person_roles,
    list_project_status,
    list_task_status,
    list_shot_priority_levels,
    list_shot_priority_types,
    list_lib_assets,
    list_lib_folders_common,
    list_lib_tags,
    list_lib_asset_types,
    list_dcc,
    list_dcc_config,
    list_apps,
    list_outsource_upload,
    list_outsource_download,
    list_outsource_log,
    list_reviewed_info,
    list_custom_publish_type,
    list_project_file_tree,
    list_comments,
    list_messages,
    list_customer_feedback,
    list_system_values,
    list_news,
)

# TODO(auth): 临时去掉 get_current_user 以恢复 C4D / 浏览器直连业务。
# 待 FORGE_API_KEYS 服务级鉴权落地后, 改回:
#   router = APIRouter(dependencies=[Depends(get_current_user_or_api_key)])
# 见 modules/auth/deps.py 注释里承诺的"内部 API：FORGE_API_KEYS 白名单"。
router = APIRouter()


def _require_session(session: Session) -> Session:
    """未配置或 session 为 None 时返回 503"""
    if not is_configured() or session is None:
        raise HTTPException(
            status_code=503,
            detail="Kidoo 未配置，请在 .env 中设置 KIDOO_DATABASE_URL",
        )
    return session


# ---------- 项目 ----------


@router.get("/projects")
def api_list_projects(session: Session = Depends(get_kidoo_session)):
    """项目列表"""
    _require_session(session)
    return list_projects(session)


@router.get("/projects/{project_id}/detail")
def api_get_project_detail(project_id: str, session: Session = Depends(get_kidoo_session)):
    """项目详情：含 start_date、end_date、fps、分辨率、creator、supervisor"""
    _require_session(session)
    proj = get_project_detail(session, project_id)
    if not proj:
        raise HTTPException(status_code=404, detail="项目未找到")
    return proj


@router.get("/projects/{project_id}")
def api_get_project(project_id: str, session: Session = Depends(get_kidoo_session)):
    """单个项目"""
    _require_session(session)
    proj = get_project(session, project_id)
    if not proj:
        raise HTTPException(status_code=404, detail="项目未找到")
    return proj


@router.get("/projects/{project_id}/shots")
def api_list_shots(
    project_id: str,
    limit: int = 1000,
    session: Session = Depends(get_kidoo_session),
):
    """项目镜头列表，含帧范围、序列、集信息"""
    _require_session(session)
    return list_shots(session, project_id=project_id, limit=limit)


@router.get("/projects/{project_id}/team")
def api_list_project_team(project_id: str, session: Session = Depends(get_kidoo_session)):
    """项目团队成员（谁在做）"""
    _require_session(session)
    return list_project_team(session, project_id)


@router.get("/projects/{project_id}/schedule/process")
def api_list_schedule_process(project_id: str, session: Session = Depends(get_kidoo_session)):
    """项目流程排期：start_date、end_date"""
    _require_session(session)
    return list_schedule_process(session, project_id)


@router.get("/projects/{project_id}/schedule/users")
def api_list_schedule_users(project_id: str, session: Session = Depends(get_kidoo_session)):
    """项目人员排期：谁在什么时间段参与"""
    _require_session(session)
    return list_schedule_users(session, project_id)


@router.get("/projects/{project_id}/schedule/review")
def api_list_schedule_review(project_id: str, session: Session = Depends(get_kidoo_session)):
    """项目审片排期"""
    _require_session(session)
    return list_schedule_review(session, project_id)


@router.get("/projects/{project_id}/episodes")
def api_list_shot_episodes(project_id: str, session: Session = Depends(get_kidoo_session)):
    """项目集列表"""
    _require_session(session)
    return list_shot_episodes(session, project_id)


@router.get("/projects/{project_id}/sequences")
def api_list_shot_sequences(project_id: str, session: Session = Depends(get_kidoo_session)):
    """项目序列列表"""
    _require_session(session)
    return list_shot_sequences(session, project_id)


@router.get("/projects/{project_id}/assets")
def api_list_project_assets(
    project_id: str,
    asset_type: str | None = None,
    active: bool = True,
    limit: int = 1000,
    session: Session = Depends(get_kidoo_session),
):
    """
    项目原资产清单 (非 shot 维度, 不含导出版本)。

    - asset_type: 逗号分隔, 仅支持 chr / prp / env, 留空=全部
    - active: True 仅返激活项目下的资产 (asset 表无 active 列, 用 project 级过滤)
    - 404: project_id 不存在
    - 400: asset_type 含非法值
    """
    _require_session(session)

    if get_project(session, project_id) is None:
        raise HTTPException(status_code=404, detail="项目未找到")

    asset_types: list[str] | None = None
    if asset_type:
        asset_types = [t.strip() for t in asset_type.split(",") if t.strip()]
        invalid = [t for t in asset_types if t not in PROJECT_ASSET_TYPES]
        if invalid:
            raise HTTPException(
                status_code=400,
                detail=f"asset_type 仅支持 {'/'.join(PROJECT_ASSET_TYPES)}, 非法值: {invalid}",
            )

    return list_project_assets(
        session,
        project_id=project_id,
        asset_types=asset_types,
        only_active_project=active,
        limit=limit,
    )


@router.get("/projects/{project_id}/reviewed")
def api_list_reviewed_info(project_id: str, limit: int = 200, session: Session = Depends(get_kidoo_session)):
    """项目审片信息"""
    _require_session(session)
    return list_reviewed_info(session, project_id=project_id, limit=limit)


@router.get("/projects/{project_id}/customer-feedback")
def api_list_customer_feedback(project_id: str, limit: int = 200, session: Session = Depends(get_kidoo_session)):
    """项目客户反馈"""
    _require_session(session)
    return list_customer_feedback(session, project_id=project_id, limit=limit)


# ---------- 镜头资产/摄影机引用 ----------


@router.get("/shots/{shot_id}/assets")
def api_list_shot_assets(
    shot_id: str,
    type: str = "asset",
    include_inactive: bool = False,
    session: Session = Depends(get_kidoo_session),
):
    """
    镜头使用的资产/摄影机引用清单。

    - type: asset | camera | all（默认 asset）
    - include_inactive: 是否包含失效项（默认 false）
    - 已剥离 DCC 内部字段（场景图节点、scene_file、deadline_job 等）
    """
    _require_session(session)
    if type not in ("asset", "camera", "all"):
        raise HTTPException(
            status_code=400,
            detail="type 仅支持 asset / camera / all",
        )
    return list_shot_assets(
        session,
        shot_id=shot_id,
        type_filter=type,
        include_inactive=include_inactive,
    )


@router.get("/shots/{shot_id}/preview")
def api_get_shot_preview(
    shot_id: str,
    process: str | None = None,
    task: str | None = None,
    session: Session = Depends(get_kidoo_session),
):
    """
    镜头最新一条带预览的版本，返回 5 种可消费产物路径。

    后端不做流程优先级判断，由调用方（插件/前端）显式传入条件：
    - process: 可选，按流程过滤（如 comp/lit/lay/ani）
    - task: 可选，按任务名过滤（如 env/chr/anim）
    - 缺省条件 → 该镜头所有任务的最新预览（按时间排）
    - 无匹配时 404

    返回字段中 thumbnail/video/sequence_frames/sequence_frames_30/source_video
    每个均含 { nas, web } 两套地址：
    - nas: P:\\kidoo\\project\\... （DCC / 本地客户端）
    - web: /files_ser/project/... （浏览器，需反向代理）
    """
    _require_session(session)
    preview = get_shot_preview(session, shot_id=shot_id, process=process, task=task)
    if preview is None:
        raise HTTPException(status_code=404, detail="该镜头暂无匹配预览")
    return preview


@router.get("/shots/{shot_id}/previews")
def api_list_shot_previews(
    shot_id: str,
    process: str | None = None,
    task: str | None = None,
    limit: int = 100,
    session: Session = Depends(get_kidoo_session),
):
    """
    镜头所有带预览的版本（时间倒序）。

    适用于插件需要展示版本下拉、自行做优先级排序等场景。
    - process / task: 可选过滤
    - limit: 默认 100
    """
    _require_session(session)
    return list_shot_previews(
        session, shot_id=shot_id, process=process, task=task, limit=limit
    )


# ---------- 任务 ----------


@router.get("/tasks")
def api_list_tasks(
    project_id: str | None = None,
    limit: int = 500,
    session: Session = Depends(get_kidoo_session),
):
    """任务列表，支持 project_id 过滤"""
    _require_session(session)
    return list_tasks(session, project_id=project_id, limit=limit)


@router.get("/tasks/{task_id}")
def api_get_task_detail(task_id: str, session: Session = Depends(get_kidoo_session)):
    """任务详情：含执行人、分配人、创建人"""
    _require_session(session)
    task = get_task_detail(session, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="任务未找到")
    return task


@router.get("/tasks/{task_id}/assignees")
def api_get_task_assignees(task_id: str, session: Session = Depends(get_kidoo_session)):
    """任务执行人/分配人/创建人"""
    _require_session(session)
    return get_task_assignees(session, task_id)


@router.get("/tasks/{task_id}/versions")
def api_list_versions_by_task(task_id: str, limit: int = 500, session: Session = Depends(get_kidoo_session)):
    """任务版本列表"""
    _require_session(session)
    return list_versions(session, task_id=task_id, limit=limit)


@router.get("/tasks/{task_id}/outsource/upload")
def api_list_outsource_upload(task_id: str, limit: int = 200, session: Session = Depends(get_kidoo_session)):
    """任务外包上传"""
    _require_session(session)
    return list_outsource_upload(session, task_id=task_id, limit=limit)


@router.get("/tasks/{task_id}/outsource/download")
def api_list_outsource_download(task_id: str, limit: int = 200, session: Session = Depends(get_kidoo_session)):
    """任务外包下载"""
    _require_session(session)
    return list_outsource_download(session, task_id=task_id, limit=limit)


@router.get("/tasks/{task_id}/outsource/log")
def api_list_outsource_log(task_id: str, limit: int = 200, session: Session = Depends(get_kidoo_session)):
    """任务外包日志"""
    _require_session(session)
    return list_outsource_log(session, task_id=task_id, limit=limit)


# ---------- 人员、流程、实体、资产、版本 ----------


@router.get("/persons")
def api_list_persons(session: Session = Depends(get_kidoo_session)):
    """人员列表"""
    _require_session(session)
    return list_persons(session)


@router.get("/processes")
def api_list_processes(session: Session = Depends(get_kidoo_session)):
    """流程定义列表"""
    _require_session(session)
    return list_processes(session)


@router.get("/entities")
def api_list_entities(
    project_id: str | None = None,
    entity_type: str | None = None,
    limit: int = 500,
    session: Session = Depends(get_kidoo_session),
):
    """实体列表（shot/asset 等）"""
    _require_session(session)
    return list_entities(session, project_id=project_id, entity_type=entity_type, limit=limit)


@router.get("/assets")
def api_list_assets(
    project_id: str | None = None,
    limit: int = 500,
    session: Session = Depends(get_kidoo_session),
):
    """资产列表"""
    _require_session(session)
    return list_assets(session, project_id=project_id, limit=limit)


@router.get("/assets/{asset_id}/publishes")
def api_list_asset_publishes(
    asset_id: str,
    session: Session = Depends(get_kidoo_session),
):
    """
    资产所有 (process, task) 维度的最新可消费产物清单。

    每条记录代表一条 publish 流水线的最新版本:
    - publish.latest_dir: _latest 稳定目录入口 (推荐 DCC 引用)
    - publish.version_dir: 当前最新版本目录 (审计/回溯)
    - review.image/video: 用户上传的预览原文件 (非 hash 派生, 可能为 null)

    返回空数组: asset 存在但暂无任何 active 版本 (200)
    """
    _require_session(session)
    return list_asset_publishes(session, asset_id)


@router.get("/asset-types")
def api_list_asset_types(session: Session = Depends(get_kidoo_session)):
    """资产类型列表"""
    _require_session(session)
    return list_asset_types(session)


@router.get("/versions")
def api_list_versions(
    task_id: str | None = None,
    limit: int = 500,
    session: Session = Depends(get_kidoo_session),
):
    """版本列表"""
    _require_session(session)
    return list_versions(session, task_id=task_id, limit=limit)


# ---------- 部门、角色、状态 ----------


@router.get("/departments")
def api_list_departments(session: Session = Depends(get_kidoo_session)):
    """部门列表"""
    _require_session(session)
    return list_departments(session)


@router.get("/person-roles")
def api_list_person_roles(session: Session = Depends(get_kidoo_session)):
    """角色列表"""
    _require_session(session)
    return list_person_roles(session)


@router.get("/project-status")
def api_list_project_status(session: Session = Depends(get_kidoo_session)):
    """项目状态列表"""
    _require_session(session)
    return list_project_status(session)


@router.get("/task-status")
def api_list_task_status(session: Session = Depends(get_kidoo_session)):
    """任务状态列表"""
    _require_session(session)
    return list_task_status(session)


@router.get("/shot-priority-levels")
def api_list_shot_priority_levels(session: Session = Depends(get_kidoo_session)):
    """镜头优先级等级"""
    _require_session(session)
    return list_shot_priority_levels(session)


@router.get("/shot-priority-types")
def api_list_shot_priority_types(session: Session = Depends(get_kidoo_session)):
    """镜头优先级类型"""
    _require_session(session)
    return list_shot_priority_types(session)


# ---------- 素材库 ----------


@router.get("/lib/assets")
def api_list_lib_assets(
    limit: int = 500,
    is_public: bool | None = None,
    session: Session = Depends(get_kidoo_session),
):
    """素材库资产"""
    _require_session(session)
    return list_lib_assets(session, limit=limit, is_public=is_public)


@router.get("/lib/folders")
def api_list_lib_folders(session: Session = Depends(get_kidoo_session)):
    """素材库公共文件夹"""
    _require_session(session)
    return list_lib_folders_common(session)


@router.get("/lib/tags")
def api_list_lib_tags(session: Session = Depends(get_kidoo_session)):
    """素材库标签"""
    _require_session(session)
    return list_lib_tags(session)


@router.get("/lib/asset-types")
def api_list_lib_asset_types(session: Session = Depends(get_kidoo_session)):
    """素材库资产类型"""
    _require_session(session)
    return list_lib_asset_types(session)


# ---------- DCC、应用 ----------


@router.get("/dcc")
def api_list_dcc(session: Session = Depends(get_kidoo_session)):
    """DCC 软件列表"""
    _require_session(session)
    return list_dcc(session)


@router.get("/dcc/config")
def api_list_dcc_config(
    dcc_id: str | None = None,
    session: Session = Depends(get_kidoo_session),
):
    """DCC 配置"""
    _require_session(session)
    return list_dcc_config(session, dcc_id=dcc_id)


@router.get("/apps")
def api_list_apps(session: Session = Depends(get_kidoo_session)):
    """应用列表"""
    _require_session(session)
    return list_apps(session)


# ---------- 外包、审片、发布 ----------


@router.get("/outsource/upload")
def api_list_outsource_upload(
    task_id: str | None = None,
    limit: int = 200,
    session: Session = Depends(get_kidoo_session),
):
    """外包上传版本"""
    _require_session(session)
    return list_outsource_upload(session, task_id=task_id, limit=limit)


@router.get("/outsource/download")
def api_list_outsource_download(
    task_id: str | None = None,
    limit: int = 200,
    session: Session = Depends(get_kidoo_session),
):
    """外包下载版本"""
    _require_session(session)
    return list_outsource_download(session, task_id=task_id, limit=limit)


@router.get("/outsource/log")
def api_list_outsource_log(
    task_id: str | None = None,
    limit: int = 200,
    session: Session = Depends(get_kidoo_session),
):
    """外包日志"""
    _require_session(session)
    return list_outsource_log(session, task_id=task_id, limit=limit)


@router.get("/schedule/review-types")
def api_list_schedule_review_type(session: Session = Depends(get_kidoo_session)):
    """审片类型"""
    _require_session(session)
    return list_schedule_review_type(session)


@router.get("/reviewed")
def api_list_reviewed_info(
    project_id: str | None = None,
    limit: int = 200,
    session: Session = Depends(get_kidoo_session),
):
    """审片信息"""
    _require_session(session)
    return list_reviewed_info(session, project_id=project_id, limit=limit)


@router.get("/custom-publish-types")
def api_list_custom_publish_type(session: Session = Depends(get_kidoo_session)):
    """自定义发布类型"""
    _require_session(session)
    return list_custom_publish_type(session)


# ---------- 文件树、评论、消息、反馈、系统 ----------


@router.get("/project-file-tree")
def api_list_project_file_tree(
    type_filter: str | None = None,
    limit: int = 500,
    session: Session = Depends(get_kidoo_session),
):
    """项目文件树"""
    _require_session(session)
    return list_project_file_tree(session, type_filter=type_filter, limit=limit)


@router.get("/comments")
def api_list_comments(limit: int = 200, session: Session = Depends(get_kidoo_session)):
    """评论列表"""
    _require_session(session)
    return list_comments(session, limit=limit)


@router.get("/messages")
def api_list_messages(limit: int = 200, session: Session = Depends(get_kidoo_session)):
    """消息列表"""
    _require_session(session)
    return list_messages(session, limit=limit)


@router.get("/customer-feedback")
def api_list_customer_feedback(
    project_id: str | None = None,
    limit: int = 200,
    session: Session = Depends(get_kidoo_session),
):
    """客户反馈"""
    _require_session(session)
    return list_customer_feedback(session, project_id=project_id, limit=limit)


@router.get("/system-values")
def api_list_system_values(session: Session = Depends(get_kidoo_session)):
    """系统配置值"""
    _require_session(session)
    return list_system_values(session)


@router.get("/news")
def api_list_news(limit: int = 100, session: Session = Depends(get_kidoo_session)):
    """新闻列表"""
    _require_session(session)
    return list_news(session, limit=limit)
