# Kidoo 模块 - 只读查询服务
# 仅 SELECT，禁止 INSERT/UPDATE/DELETE
# 使用 pandas 批量读取优化，显式循环便于维护扩展

from typing import List, Optional, Literal
import pandas as pd
from sqlmodel import Session
from sqlalchemy import text


# 镜头资产引用类型枚举：asset=资产引用，camera=摄影机引用，all=全部
ShotAssetType = Literal["asset", "camera", "all"]


def _serialize_value(v) -> any:
    """序列化单个值：uuid -> str，datetime -> isoformat"""
    if v is None or (hasattr(v, "__str__") and str(v) == "NaT"):
        return None
    if hasattr(v, "hex"):
        return str(v)
    if hasattr(v, "isoformat"):
        return v.isoformat()
    if hasattr(v, "item"):  # numpy scalar
        return v.item()
    return v


def _row_to_dict(row) -> dict:
    """将 SQL 结果行转为 dict"""
    if row is None:
        return {}
    d = dict(row._mapping)
    for k in d:
        d[k] = _serialize_value(d[k])
    return d


def _df_to_list(df: pd.DataFrame) -> List[dict]:
    """DataFrame 转 list[dict]，显式遍历序列化"""
    result = []
    records = df.to_dict(orient="records")
    for rec in records:
        d = {}
        for k, v in rec.items():
            d[k] = _serialize_value(v)
        result.append(d)
    return result


def _fetch_df(session: Session, sql: str, params: dict) -> pd.DataFrame:
    """使用 pandas 批量读取 SQL 结果"""
    return pd.read_sql(text(sql), session.get_bind(), params=params)


def _fetch_list(session: Session, sql: str, params: Optional[dict] = None) -> List[dict]:
    """批量读取并返回 list[dict]"""
    if params is None:
        params = {}
    df = _fetch_df(session, sql, params)
    return _df_to_list(df)


def list_projects(session: Session) -> List[dict]:
    """项目列表"""
    sql = "SELECT id, code, name, created_at, updated_at, active FROM project WHERE active IS NOT FALSE ORDER BY created_at DESC"
    result = _fetch_list(session, sql)
    return result


def get_project(session: Session, project_id: str) -> Optional[dict]:
    """单个项目"""
    df = _fetch_df(session, "SELECT id, code, name, created_at, updated_at, active FROM project WHERE id = :id", {"id": project_id})
    if df.empty:
        return None
    rows = _df_to_list(df)
    return rows[0]


def list_tasks(
    session: Session,
    project_id: Optional[str] = None,
    limit: int = 500,
) -> List[dict]:
    """任务列表，支持 project_id 过滤"""
    if project_id:
        sql = """
            SELECT id, name, description, process, task_type, creator, project_id, entity_id,
                   duration, estimation, priority, start_date, end_date, due_date, active, created_at, updated_at
            FROM task WHERE project_id = :project_id AND (active IS NULL OR active IS NOT FALSE)
            ORDER BY created_at DESC LIMIT :limit
        """
        params = {"project_id": project_id, "limit": limit}
    else:
        sql = """
            SELECT id, name, description, process, task_type, creator, project_id, entity_id,
                   duration, estimation, priority, start_date, end_date, due_date, active, created_at, updated_at
            FROM task WHERE (active IS NULL OR active IS NOT FALSE)
            ORDER BY created_at DESC LIMIT :limit
        """
        params = {"limit": limit}
    return _fetch_list(session, sql, params)


def list_persons(session: Session) -> List[dict]:
    """人员列表，不含 password"""
    sql = """
        SELECT id, username, name, alias, active, outsourcing, created_at, updated_at
        FROM person WHERE active IS NOT FALSE ORDER BY name
    """
    return _fetch_list(session, sql)


def list_processes(session: Session) -> List[dict]:
    """流程定义列表"""
    sql = """
        SELECT id, name, fullname, alias, color, type, sort, active, created_at, updated_at
        FROM process WHERE active IS NOT FALSE ORDER BY sort NULLS LAST, name
    """
    return _fetch_list(session, sql)


# ---------- 项目镜头 ----------


def list_shots(
    session: Session,
    project_id: str,
    limit: int = 1000,
) -> List[dict]:
    """项目镜头列表，含 shot_info 帧范围、entity.active 软删标记"""
    # active 字段位于 entity 表，shot 通过 entity_id 关联
    sql = """
        SELECT s.id, s.name, s.shot_type, s.creator, s.project_id, s.entity_id,
               si.fps, si.frame_start, si.frame_end, si.frame_duration,
               ssl.episode_id, ssl.sequence_id,
               se.name as episode_name, sq.name as sequence_name,
               e.active
        FROM shot s
        LEFT JOIN shot_info si ON si.shot_id = s.id
        LEFT JOIN shot_sequence_link ssl ON ssl.shot_id = s.id
        LEFT JOIN shot_episode se ON se.id = ssl.episode_id
        LEFT JOIN shot_sequence sq ON sq.id = ssl.sequence_id
        LEFT JOIN entity e ON e.id = s.entity_id
        WHERE s.project_id = :project_id
        ORDER BY se.name, sq.name, s.name
        LIMIT :limit
    """
    params = {"project_id": project_id, "limit": limit}
    return _fetch_list(session, sql, params)


# ---------- 镜头资产/摄影机引用 ----------


# _pub 路径标记，用于倒推项目镜头根目录
_PUB_MARKER = "/_pub/"
# 镜头 publish 子目录命名（asset 资产 / camera 实际落盘叫 cam）
_PUB_SUBDIR = {"asset": "asset", "camera": "cam"}


def _build_latest_cache_path(item_type: str, item_name: str, asset_path: Optional[str]) -> Optional[str]:
    """
    从 asset_path 倒推 _pub 根目录，拼出 _latest 下不带版本号的稳定路径。
    asset_path 形如：P:/<project>/shots/<shot>/_pub/asset/<item_name>
    返回：     P:/<project>/shots/<shot>/_pub/_latest/<asset|cam>/<item_name>.abc
    """
    if not asset_path or not item_name:
        return None
    idx = asset_path.find(_PUB_MARKER)
    if idx == -1:
        return None
    subdir = _PUB_SUBDIR.get(item_type)
    if subdir is None:
        return None
    pub_root = asset_path[: idx + len(_PUB_MARKER)]
    return f"{pub_root}_latest/{subdir}/{item_name}.abc"


def _extract_frame_range(data: Optional[dict]) -> Optional[dict]:
    """从 jsonb.animation 中提取 fps/start/end，缺失返回 None"""
    if not isinstance(data, dict):
        return None
    anim = data.get("animation")
    if not isinstance(anim, dict):
        return None
    fps = anim.get("fps")
    start = anim.get("frameStart")
    end = anim.get("frameEnd")
    if fps is None and start is None and end is None:
        return None
    return {"fps": fps, "start": start, "end": end}


def _shape_shot_asset_row(row: dict) -> dict:
    """
    将 shot_published_items 原始行转为前端友好结构。
    剥离 DCC 内部字段（top_node、scene_file、deadline_job 等），
    保留下游可消费的产物路径（cache_file/cache_file_name）。
    jsonb data 不外传。
    """
    data = row.get("data") if isinstance(row.get("data"), dict) else {}
    item_type = row.get("type")
    item_name = row.get("item_name")
    asset_path = row.get("asset_path") or row.get("path")

    return {
        "id": row.get("id"),
        "type": item_type,
        "name": item_name,
        "display_name": data.get("asset_name") if data else None,
        "namespace": row.get("namespace"),
        "asset_path": asset_path,
        "reference_file": data.get("ref_file") if data else None,
        # 镜头缓存产物：当前发布版本（带 vXXX）
        "cache_file": (data.get("out_file_path") if data else None) or row.get("out_file"),
        "cache_file_name": data.get("out_file_name") if data else None,
        # _latest 稳定路径：永远指向最新版（不含版本号），下游订阅推荐使用
        "latest_cache_file": _build_latest_cache_path(item_type, item_name, asset_path),
        "version": data.get("asset_pub_version") if data else row.get("asset_ver"),
        "process": data.get("asset_pub_process") if data else row.get("asset_process"),
        "task_name": data.get("asset_pub_task_name") if data else None,
        "frame_range": _extract_frame_range(data),
        "active": row.get("active"),
        "created_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
    }


def list_shot_assets(
    session: Session,
    shot_id: str,
    type_filter: ShotAssetType = "asset",
    include_inactive: bool = False,
) -> List[dict]:
    """
    镜头使用的资产/摄影机引用清单。

    数据来源：shot_published_items.entity_id 关联 shot.entity_id
    （shot_id 列在该表始终为 NULL，是死字段，不可用）。

    资产元数据冗余存于 jsonb data，本函数已剥离 DCC 内部字段，
    仅返回前端可用的语义层数据。
    """
    conditions = ["s.id = :shot_id"]
    params: dict = {"shot_id": shot_id}

    if type_filter != "all":
        conditions.append("spi.type = :type_filter")
        params["type_filter"] = type_filter

    if not include_inactive:
        conditions.append("(spi.active IS NULL OR spi.active IS NOT FALSE)")

    where = " AND ".join(conditions)
    sql = f"""
        SELECT spi.id, spi.type, spi.item_name, spi.namespace,
               spi.path, spi.asset_path, spi.out_file,
               spi.asset_ver, spi.asset_process,
               spi.active, spi.created_at, spi.updated_at,
               spi.data
        FROM shot s
        JOIN shot_published_items spi ON spi.entity_id = s.entity_id
        WHERE {where}
        ORDER BY spi.type, spi.index NULLS LAST, spi.item_name
    """
    rows = _fetch_list(session, sql, params)

    result = []
    for row in rows:
        result.append(_shape_shot_asset_row(row))
    return result


# ---------- 镜头缩略图 / 预览 ----------


# Kidoo 系统在 NAS 上的预览根目录
_KIDOO_NAS_ROOT = "P:/kidoo/project"
# 文件服务器 web 反向代理根（与 _KIDOO_NAS_ROOT 内容一一对应）
_KIDOO_WEB_ROOT = "/files_ser/project"

# 派生产物文件后缀（按 hash 命名）
_PREVIEW_DERIVED_EXT = {
    "thumbnail": ".pre.jpg",       # 静态缩略图
    "video": ".mp4",                # 转码后可在浏览器播放的视频
    "sequence_frames": ".ps.jpg",   # 序列帧拼图（鼠标悬停预览常用）
    "sequence_frames_30": ".ps30.jpg",  # 30 帧拼图
}


def _build_review_rel(
    project_code: str,
    shot_name: str,
    process: str,
    task_name: str,
    version_name: str,
) -> Optional[str]:
    """统一拼出 review 目录的相对路径"""
    if not all([project_code, shot_name, process, task_name, version_name]):
        return None
    return f"{project_code}/shots/{shot_name}/{process}/{task_name}/{version_name}/review"


def _build_preview_assets(
    project_code: str,
    shot_name: str,
    process: str,
    task_name: str,
    version_name: str,
    file_hash: str,
    ori_file: str,
) -> dict:
    """
    构造该版本下所有可用的预览产物路径，每个产物含 nas + web 两套地址。
    NAS 用于 DCC / Electron 等本地客户端，web 用于浏览器（需反向代理）。
    """
    rel = _build_review_rel(project_code, shot_name, process, task_name, version_name)
    if not rel:
        return {}

    nas_root = f"{_KIDOO_NAS_ROOT}/{rel}".replace("/", "\\")
    web_root = f"{_KIDOO_WEB_ROOT}/{rel}"

    result: dict = {}
    if file_hash:
        for key, ext in _PREVIEW_DERIVED_EXT.items():
            result[key] = {
                "nas": f"{nas_root}\\{file_hash}{ext}",
                "web": f"{web_root}/{file_hash}{ext}",
            }
    if ori_file:
        result["source_video"] = {
            "nas": f"{nas_root}\\{ori_file}",
            "web": f"{web_root}/{ori_file}",
        }
    return result


def _shape_preview_row(row: dict) -> dict:
    """将 version_file_link JOIN 结果整形为前端友好结构"""
    project_code = row.get("project_code") or ""
    shot_name = row.get("shot_name") or ""
    process = row.get("process") or ""
    task_name = row.get("task_name") or ""
    version_name = row.get("version_name") or ""
    ori_file = row.get("ori_file") or ""
    file_hash = row.get("pre_file") or ""

    assets = _build_preview_assets(
        project_code, shot_name, process, task_name, version_name, file_hash, ori_file,
    )

    return {
        "version": version_name,
        "process": process,
        "task": task_name,
        "type": row.get("type"),
        "ori_file": ori_file,
        "hash": file_hash,
        # 派生产物（hash 命名，每个含 nas + web 两套）
        "thumbnail": assets.get("thumbnail"),
        "video": assets.get("video"),
        "sequence_frames": assets.get("sequence_frames"),
        "sequence_frames_30": assets.get("sequence_frames_30"),
        # 原始上传视频（人眼可读名）
        "source_video": assets.get("source_video"),
        "created_at": row.get("created_at"),
    }


def _query_shot_previews(
    session: Session,
    shot_id: str,
    process: Optional[str],
    task: Optional[str],
    limit: Optional[int],
) -> List[dict]:
    """
    通用查询：按可选 process/task 过滤，返回带预览的版本（按时间倒序）。
    limit=None 表示不限制；limit=1 用于"取最新一条"。
    """
    conditions = [
        "s.id = :shot_id",
        "vfl.pre_file IS NOT NULL",
        "(v.active IS NULL OR v.active IS NOT FALSE)",
    ]
    params: dict = {"shot_id": shot_id}

    if process:
        conditions.append("t.process = :process")
        params["process"] = process
    if task:
        conditions.append("t.name = :task")
        params["task"] = task

    where = " AND ".join(conditions)
    limit_clause = ""
    if limit is not None:
        limit_clause = "LIMIT :limit"
        params["limit"] = limit

    sql = f"""
        SELECT v.id AS version_id, v.name AS version_name, v.created_at,
               t.name AS task_name, t.process,
               vfl.type, vfl.ori_file, vfl.pre_file,
               s.name AS shot_name,
               p.code AS project_code
        FROM shot s
        JOIN task t ON t.entity_id = s.entity_id
        JOIN version v ON v.task_id = t.id
        JOIN version_file_link vfl ON vfl.version_id = v.id
        JOIN project p ON p.id = s.project_id
        WHERE {where}
        ORDER BY v.created_at DESC
        {limit_clause}
    """
    rows = _fetch_list(session, sql, params)
    result = []
    for row in rows:
        result.append(_shape_preview_row(row))
    return result


def get_shot_preview(
    session: Session,
    shot_id: str,
    process: Optional[str] = None,
    task: Optional[str] = None,
) -> Optional[dict]:
    """
    取镜头匹配条件下最新一条带预览的版本。

    后端不做"流程优先级"业务判断，调用方（插件/前端）显式传 process/task。
    缺省条件返回该镜头**所有任务的最新预览**（仅按时间排）。

    流程：shot → entity → task → version → version_file_link
    pre_file 为内容 hash，配合 project/shot/process/task/version 派生路径。
    """
    rows = _query_shot_previews(session, shot_id, process, task, limit=1)
    if not rows:
        return None
    return rows[0]


def list_shot_previews(
    session: Session,
    shot_id: str,
    process: Optional[str] = None,
    task: Optional[str] = None,
    limit: int = 100,
) -> List[dict]:
    """
    列出镜头所有带预览的版本（按时间倒序）。
    适用于插件展示"可选预览版本下拉"或自行排序场景。
    """
    return _query_shot_previews(session, shot_id, process, task, limit=limit)


# ---------- 任务执行人 / 分配人（单次查询合并）----------


def get_task_assignees(session: Session, task_id: str) -> dict:
    """
    获取任务的执行人、分配人、创建人。
    单次 SQL UNION 查询，减少往返。
    返回 { assignees: [], assigners: [], creator: {} }
    """
    sql = """
        SELECT 'assignee' as role, p.id, p.username, p.name, p.alias
        FROM task_assignee_link tal
        JOIN person p ON p.id = tal.person_id
        WHERE tal.task_id = :task_id
        UNION ALL
        SELECT 'assigner', p.id, p.username, p.name, p.alias
        FROM task_assigner_link tal
        JOIN person p ON p.id = tal.person_id
        WHERE tal.task_id = :task_id
        UNION ALL
        SELECT 'creator', p.id, p.username, p.name, p.alias
        FROM task t
        JOIN person p ON p.id = t.creator
        WHERE t.id = :task_id AND t.creator IS NOT NULL
    """
    rows = _fetch_list(session, sql, {"task_id": task_id})

    assignees = []
    assigners = []
    creator = None

    for row in rows:
        person = {"id": row["id"], "username": row["username"], "name": row["name"], "alias": row["alias"]}
        role = row.get("role")
        if role == "assignee":
            assignees.append(person)
        elif role == "assigner":
            assigners.append(person)
        elif role == "creator":
            creator = person

    return {"assignees": assignees, "assigners": assigners, "creator": creator}


def get_task_detail(session: Session, task_id: str) -> Optional[dict]:
    """任务详情，含执行人/分配人/创建人"""
    df = _fetch_df(
        session,
        """
        SELECT id, name, description, process, task_type, creator, project_id, entity_id,
               duration, estimation, priority, start_date, end_date, due_date,
               active, created_at, updated_at
        FROM task WHERE id = :id
        """,
        {"id": task_id},
    )
    if df.empty:
        return None

    rows = _df_to_list(df)
    task = rows[0]

    people = get_task_assignees(session, task_id)
    task["assignees"] = people["assignees"]
    task["assigners"] = people["assigners"]
    task["creator_info"] = people["creator"]

    return task


# ---------- 项目详情（单次 JOIN 查询）----------


def get_project_detail(session: Session, project_id: str) -> Optional[dict]:
    """
    项目详情：含 project_info 的 start_date、end_date、fps、分辨率、
    creator、supervisor 等。单次 LEFT JOIN 查询。
    """
    proj = get_project(session, project_id)
    if proj is None:
        return None

    sql = """
        SELECT pi.fps, pi.resolution_x, pi.resolution_y, pi.production_type,
               pi.start_date, pi.end_date, pi.description, pi.file_tree,
               pi.creator as info_creator_id, pi.supervisor as info_supervisor_id,
               pc.name as creator_name, pc.username as creator_username,
               ps.name as supervisor_name, ps.username as supervisor_username
        FROM project_info pi
        LEFT JOIN person pc ON pc.id = pi.creator
        LEFT JOIN person ps ON ps.id = pi.supervisor
        WHERE pi.project_id = :project_id
        LIMIT 1
    """
    df = _fetch_df(session, sql, {"project_id": project_id})

    if df.empty:
        proj["info"] = None
        return proj

    rows = _df_to_list(df)
    info = rows[0]

    creator_name = info.get("creator_name") or info.get("creator_username")
    supervisor_name = info.get("supervisor_name") or info.get("supervisor_username")

    info["creator_name"] = creator_name
    info["supervisor_name"] = supervisor_name

    proj["info"] = info
    return proj


# ---------- 项目团队 ----------


def list_project_team(session: Session, project_id: str) -> List[dict]:
    """项目团队成员"""
    sql = """
        SELECT p.id, p.username, p.name, p.alias, p.active, p.outsourcing, ppl.id as link_id
        FROM project_person_link ppl
        JOIN person p ON p.id = ppl.person_id
        WHERE ppl.project_id = :project_id
        ORDER BY p.name
    """
    return _fetch_list(session, sql, {"project_id": project_id})


# ---------- 排期 ----------


def list_schedule_process(session: Session, project_id: str) -> List[dict]:
    """项目流程排期"""
    sql = """
        SELECT sppl.id, sppl.project_id, sppl.process_id, sppl.description,
               sppl.start_date, sppl.end_date, sppl.visibility,
               sppl.created_at, sppl.updated_at,
               p.name as process_name, p.fullname as process_fullname, p.color
        FROM schedule_project_process_link sppl
        LEFT JOIN process p ON p.id = sppl.process_id
        WHERE sppl.project_id = :project_id
        ORDER BY sppl.start_date NULLS LAST
    """
    return _fetch_list(session, sql, {"project_id": project_id})


def list_schedule_users(session: Session, project_id: str) -> List[dict]:
    """项目人员排期"""
    sql = """
        SELECT spul.id, spul.project_id, spul.user_id, spul.creator,
               spul.description, spul.start_date, spul.end_date, spul.visibility,
               spul.created_at, spul.updated_at,
               p.username, p.name, p.alias
        FROM schedule_project_user_link spul
        LEFT JOIN person p ON p.id = spul.user_id
        WHERE spul.project_id = :project_id
        ORDER BY spul.start_date NULLS LAST
    """
    return _fetch_list(session, sql, {"project_id": project_id})


# ---------- 实体 ----------


def list_entities(
    session: Session,
    project_id: Optional[str] = None,
    entity_type: Optional[str] = None,
    limit: int = 500,
) -> List[dict]:
    """实体列表"""
    conditions = ["(active IS NULL OR active IS NOT FALSE)"]
    params = {"limit": limit}

    if project_id:
        conditions.append("project_id = :project_id")
        params["project_id"] = project_id
    if entity_type:
        conditions.append("entity_type = :entity_type")
        params["entity_type"] = entity_type

    where = " AND ".join(conditions)
    sql = f"""
        SELECT id, entity_type, description, project_id, created_at, updated_at, active
        FROM entity WHERE {where}
        ORDER BY created_at DESC
        LIMIT :limit
    """
    return _fetch_list(session, sql, params)


# ---------- 资产 (Asset) ----------


def list_assets(
    session: Session,
    project_id: Optional[str] = None,
    limit: int = 500,
) -> List[dict]:
    """项目资产列表，含 entity.active 软删标记"""
    # active 字段位于 entity 表，asset 通过 entity_id 关联
    if project_id:
        sql = """
            SELECT a.id, a.name, a.alias, a.asset_type, a.asset_type_id, a.creator, a.project_id, a.entity_id,
                   e.active
            FROM asset a
            LEFT JOIN entity e ON e.id = a.entity_id
            WHERE a.project_id = :project_id
            ORDER BY a.name
            LIMIT :limit
        """
        params = {"project_id": project_id, "limit": limit}
    else:
        sql = """
            SELECT a.id, a.name, a.alias, a.asset_type, a.asset_type_id, a.creator, a.project_id, a.entity_id,
                   e.active
            FROM asset a
            LEFT JOIN entity e ON e.id = a.entity_id
            ORDER BY a.name
            LIMIT :limit
        """
        params = {"limit": limit}
    return _fetch_list(session, sql, params)


def list_asset_types(session: Session) -> List[dict]:
    """资产类型列表"""
    sql = "SELECT id, name, full_name, created_at, updated_at FROM asset_type"
    return _fetch_list(session, sql)


# 资产 NAS 落盘根 (与 shot 不同, 资产不在 kidoo/project 子目录下)
# 模板: P:\<code>\assets\<asset_type>\<asset_name>\<process>\<task>\...
_ASSET_NAS_ROOT = "P:"
# web 反代根, 与 NAS 一一对应
_ASSET_WEB_ROOT = "/files_ser"


def _build_asset_publish_paths(
    project_code: str,
    asset_type: str,
    asset_name: str,
    process: str,
    task_name: str,
    version_name: Optional[str],
) -> dict:
    """
    拼资产的 publish 路径 (abc 等导出物):
      _latest 稳定指向最新版 (DCC 引用推荐用这个, 永远不变)
      version_dir 指向具体版本 (审计/回溯用)
    数据库里没有 abc 文件名记录, 仅返回目录入口, 客户端按约定补全。
    """
    if not all([project_code, asset_type, asset_name, process, task_name]):
        return {}
    base_rel = f"{project_code}/assets/{asset_type}/{asset_name}/{process}/{task_name}"
    base_nas = f"{_ASSET_NAS_ROOT}/{base_rel}".replace("/", "\\")
    base_web = f"{_ASSET_WEB_ROOT}/{base_rel}"

    result = {
        "latest_dir": {
            "nas": f"{base_nas}\\_latest",
            "web": f"{base_web}/_latest",
        }
    }
    if version_name:
        result["version_dir"] = {
            "nas": f"{base_nas}\\{version_name}",
            "web": f"{base_web}/{version_name}",
        }
    return result


def _build_asset_review_file(
    project_code: str,
    asset_type: str,
    asset_name: str,
    process: str,
    task_name: str,
    version_name: str,
    ori_file: str,
) -> Optional[dict]:
    """
    拼资产预览文件 (用户原始上传, 非派生产物, 不走 hash 命名):
      P:\\<code>\\assets\\<type>\\<name>\\<process>\\<task>\\_review\\<version>\\<ori_file>
    """
    if not all([project_code, asset_type, asset_name, process, task_name, version_name, ori_file]):
        return None
    base_rel = f"{project_code}/assets/{asset_type}/{asset_name}/{process}/{task_name}/_review/{version_name}"
    return {
        "nas": f"{_ASSET_NAS_ROOT}/{base_rel}/{ori_file}".replace("/", "\\"),
        "web": f"{_ASSET_WEB_ROOT}/{base_rel}/{ori_file}",
        "filename": ori_file,
    }


def list_asset_publishes(session: Session, asset_id: str) -> List[dict]:
    """
    资产所有 (process, task) 维度的最新可消费产物清单。

    一条记录 = 一条 publish 流水线的最新版本:
      - publish 产物 (abc/fbx): latest_dir + version_dir, 仅给目录入口 (DB 无文件名记录)
      - review 产物 (图/视频): 用户上传的原文件, 走 _review\\<version>\\<ori_file>
        资产不走 shot 那套派生转换 (无 .pre.jpg / .ps.jpg / hash 命名)

    数据链路: asset → task → version (DISTINCT ON 每 task 最新一版)
              → version_file_link (image/video 各取最新一条)
    """
    # 1) 每个 task 的最新 version + 该 asset 的上下文
    head_sql = """
        SELECT DISTINCT ON (t.id)
               v.id AS version_id,
               v.name AS version_name,
               v.index AS version_index,
               v.created_at,
               t.id AS task_id,
               t.name AS task_name,
               t.process,
               a.id AS asset_id,
               a.name AS asset_name,
               a.asset_type,
               p.code AS project_code,
               p.id AS project_id
        FROM asset a
        JOIN project p ON p.id = a.project_id
        JOIN task t ON t.entity_id = a.entity_id
        JOIN version v ON v.task_id = t.id
        WHERE a.id = :asset_id
          AND (v.active IS NULL OR v.active = TRUE)
          AND (t.active IS NULL OR t.active = TRUE)
        ORDER BY t.id, v.index DESC NULLS LAST, v.created_at DESC
    """
    heads = _fetch_list(session, head_sql, {"asset_id": asset_id})
    if not heads:
        return []

    # 2) 一次性查所有相关 version 的 vfl (image + video 各取最新一条)
    version_ids = [h["version_id"] for h in heads]
    # text[] -> uuid[] 显式 cast, 否则 psycopg2 默认绑 text 跟 uuid 列比较会报 operator does not exist
    vfl_sql = """
        SELECT DISTINCT ON (version_id, type)
               version_id, type, ori_file, pre_file
        FROM version_file_link
        WHERE version_id = ANY(CAST(:version_ids AS uuid[]))
          AND type IN ('image', 'video')
        ORDER BY version_id, type, ori_file DESC
    """
    vfl_rows = _fetch_list(session, vfl_sql, {"version_ids": [str(v) for v in version_ids]})

    # vfl 按 version_id 索引化
    vfl_index: dict = {}
    for row in vfl_rows:
        vid = row["version_id"]
        bucket = vfl_index.setdefault(vid, {})
        bucket[row["type"]] = row

    result = []
    for h in heads:
        paths = _build_asset_publish_paths(
            h["project_code"], h["asset_type"], h["asset_name"],
            h["process"], h["task_name"], h["version_name"],
        )
        vfl_bucket = vfl_index.get(h["version_id"], {})
        image_row = vfl_bucket.get("image")
        video_row = vfl_bucket.get("video")

        review = {"image": None, "video": None}
        if image_row and image_row.get("ori_file"):
            review["image"] = _build_asset_review_file(
                h["project_code"], h["asset_type"], h["asset_name"],
                h["process"], h["task_name"], h["version_name"],
                image_row["ori_file"],
            )
        if video_row and video_row.get("ori_file"):
            review["video"] = _build_asset_review_file(
                h["project_code"], h["asset_type"], h["asset_name"],
                h["process"], h["task_name"], h["version_name"],
                video_row["ori_file"],
            )

        result.append({
            "asset_id": h["asset_id"],
            "asset_name": h["asset_name"],
            "asset_type": h["asset_type"],
            "process": h["process"],
            "task_id": h["task_id"],
            "task_name": h["task_name"],
            "version_id": h["version_id"],
            "version_name": h["version_name"],
            "version_index": h["version_index"],
            "created_at": h["created_at"],
            "publish": paths,
            "review": review,
        })

    result.sort(key=lambda r: (r["process"] or "", r["task_name"] or ""))
    return result


# 项目原资产合法 asset_type 枚举 (chr=角色, prp=道具, env=环境)
PROJECT_ASSET_TYPES = ("chr", "prp", "env")


def list_project_assets(
    session: Session,
    project_id: str,
    asset_types: Optional[List[str]] = None,
    only_active_project: bool = True,
    limit: int = 1000,
) -> List[dict]:
    """
    项目原资产清单 (非 shot 维度, 不含导出版本)。

    - asset 表无 active 列, 用 project.active 做项目级过滤
    - display_name 服务端兜底: COALESCE(NULLIF(alias,''), name), 客户端零分支
    - asset_type_full 关联 asset_type.full_name, 给 UI 标签直接用
    - asset_types 走 ANY(:list), 由 PG 处理, 路由层无需 if/elif 分支
    """
    conditions = ["a.project_id = :project_id"]
    params: dict = {"project_id": project_id, "limit": limit}

    if only_active_project:
        conditions.append("p.active = TRUE")

    if asset_types:
        conditions.append("a.asset_type = ANY(:asset_types)")
        params["asset_types"] = list(asset_types)

    where = " AND ".join(conditions)
    sql = f"""
        SELECT a.id,
               a.name,
               a.alias,
               COALESCE(NULLIF(a.alias, ''), a.name) AS display_name,
               a.asset_type,
               at.full_name AS asset_type_full,
               a.entity_id,
               a.project_id
        FROM asset a
        JOIN project p ON p.id = a.project_id
        LEFT JOIN asset_type at ON at.id = a.asset_type_id
        WHERE {where}
        ORDER BY a.asset_type, a.name
        LIMIT :limit
    """
    return _fetch_list(session, sql, params)


# ---------- 版本 (Version) ----------


def list_versions(
    session: Session,
    task_id: Optional[str] = None,
    limit: int = 500,
) -> List[dict]:
    """版本列表，支持 task_id 过滤"""
    if task_id:
        sql = """
            SELECT id, task_id, index, name, comment, creator, version_type, created_at, updated_at, active, data
            FROM version WHERE task_id = :task_id AND (active IS NULL OR active IS NOT FALSE)
            ORDER BY index DESC LIMIT :limit
        """
        params = {"task_id": task_id, "limit": limit}
    else:
        sql = """
            SELECT id, task_id, index, name, comment, creator, version_type, created_at, updated_at, active, data
            FROM version WHERE (active IS NULL OR active IS NOT FALSE)
            ORDER BY created_at DESC LIMIT :limit
        """
        params = {"limit": limit}
    return _fetch_list(session, sql, params)


# ---------- 集 / 序列 ----------


def list_shot_episodes(session: Session, project_id: str) -> List[dict]:
    """项目集列表"""
    sql = """
        SELECT id, name, created_at, updated_at, creator, project_id
        FROM shot_episode WHERE project_id = :project_id ORDER BY name
    """
    return _fetch_list(session, sql, {"project_id": project_id})


def list_shot_sequences(session: Session, project_id: str) -> List[dict]:
    """项目序列列表"""
    sql = """
        SELECT id, name, created_at, updated_at, creator, project_id
        FROM shot_sequence WHERE project_id = :project_id ORDER BY name
    """
    return _fetch_list(session, sql, {"project_id": project_id})


# ---------- 部门、角色、状态 ----------


def list_departments(session: Session) -> List[dict]:
    """部门列表"""
    sql = "SELECT id, name, created_at, updated_at FROM department"
    return _fetch_list(session, sql)


def list_person_roles(session: Session) -> List[dict]:
    """角色列表"""
    sql = "SELECT id, name FROM person_role"
    return _fetch_list(session, sql)


def list_project_status(session: Session) -> List[dict]:
    """项目状态列表"""
    sql = "SELECT id, name, color, created_at, updated_at FROM project_status"
    return _fetch_list(session, sql)


def list_task_status(session: Session) -> List[dict]:
    """任务状态列表"""
    sql = "SELECT id, name, color, created_at, updated_at FROM task_status"
    return _fetch_list(session, sql)


def list_shot_priority_levels(session: Session) -> List[dict]:
    """镜头优先级等级"""
    sql = "SELECT id, name, short_name, color, sort, created_at, updated_at FROM shot_priority_levels ORDER BY sort"
    return _fetch_list(session, sql)


def list_shot_priority_types(session: Session) -> List[dict]:
    """镜头优先级类型"""
    sql = "SELECT id, name, short_name, color, sort, created_at, updated_at FROM shot_priority_type ORDER BY sort"
    return _fetch_list(session, sql)


# ---------- 素材库 (Library) ----------


def list_lib_assets(
    session: Session,
    limit: int = 500,
    is_public: Optional[bool] = None,
) -> List[dict]:
    """素材库资产列表"""
    conditions = ["(is_delete IS NULL OR is_delete IS FALSE)"]
    params = {"limit": limit}
    if is_public is not None:
        conditions.append("is_public = :is_public")
        params["is_public"] = is_public
    where = " AND ".join(conditions)
    sql = f"""
        SELECT uuid, name, description, base_name, path, year, ext, size, active, is_public, preview_type, created, updated
        FROM lib_asset WHERE {where}
        ORDER BY updated DESC NULLS LAST
        LIMIT :limit
    """
    return _fetch_list(session, sql, params)


def list_lib_folders_common(session: Session) -> List[dict]:
    """素材库公共文件夹"""
    sql = """
        SELECT id, name, description, parent_id, tags, is_deleted, created, updated
        FROM lib_folder_common WHERE (is_deleted IS NULL OR is_deleted IS FALSE) ORDER BY name
    """
    return _fetch_list(session, sql)


def list_lib_tags(session: Session) -> List[dict]:
    """素材库标签"""
    sql = """
        SELECT id, name, is_deleted, created, updated
        FROM lib_tags WHERE (is_deleted IS NULL OR is_deleted IS FALSE) ORDER BY name
    """
    return _fetch_list(session, sql)


def list_lib_asset_types(session: Session) -> List[dict]:
    """素材库资产类型"""
    sql = """
        SELECT id, name, alias, description, data, created, updated, is_delete
        FROM lib_asset_type WHERE (is_delete IS NULL OR is_delete IS FALSE) ORDER BY name
    """
    return _fetch_list(session, sql)


# ---------- DCC / 应用 ----------


def list_dcc(session: Session) -> List[dict]:
    """DCC 软件列表"""
    sql = "SELECT id, name, alias, description, icon_url, created_at, updated_at FROM dcc"
    return _fetch_list(session, sql)


def list_dcc_config(session: Session, dcc_id: Optional[str] = None) -> List[dict]:
    """DCC 配置"""
    if dcc_id:
        sql = """
            SELECT id, dcc_id, description, version, command, is_default, created_at, updated_at
            FROM dcc_config WHERE dcc_id = :dcc_id
        """
        params = {"dcc_id": dcc_id}
    else:
        sql = "SELECT id, dcc_id, description, version, command, is_default, created_at, updated_at FROM dcc_config"
        params = {}
    return _fetch_list(session, sql, params)


def list_apps(session: Session) -> List[dict]:
    """应用列表"""
    sql = "SELECT id, name, alias, description, type, app_group, icon, version, command, created_at, updated_at, common FROM app"
    return _fetch_list(session, sql)


# ---------- 外包 ----------


def list_outsource_upload(session: Session, task_id: Optional[str] = None, limit: int = 200) -> List[dict]:
    """外包上传版本"""
    if task_id:
        sql = """
            SELECT index, task_id, ver_id, ver_path, pub_type, created_at, updated_at, is_done, percentage, size, response_data
            FROM outsource_upload_version WHERE task_id = :task_id ORDER BY created_at DESC LIMIT :limit
        """
        params = {"task_id": task_id, "limit": limit}
    else:
        sql = """
            SELECT index, task_id, ver_id, ver_path, pub_type, created_at, updated_at, is_done, percentage, size, response_data
            FROM outsource_upload_version ORDER BY created_at DESC LIMIT :limit
        """
        params = {"limit": limit}
    return _fetch_list(session, sql, params)


def list_outsource_download(session: Session, task_id: Optional[str] = None, limit: int = 200) -> List[dict]:
    """外包下载版本"""
    if task_id:
        sql = """
            SELECT index, task_id, ver_id, ver_path, pub_type, created_at, updated_at, is_done, percentage, size, response_data
            FROM outsource_download_version WHERE task_id = :task_id ORDER BY created_at DESC LIMIT :limit
        """
        params = {"task_id": task_id, "limit": limit}
    else:
        sql = """
            SELECT index, task_id, ver_id, ver_path, pub_type, created_at, updated_at, is_done, percentage, size, response_data
            FROM outsource_download_version ORDER BY created_at DESC LIMIT :limit
        """
        params = {"limit": limit}
    return _fetch_list(session, sql, params)


def list_outsource_log(session: Session, task_id: Optional[str] = None, limit: int = 200) -> List[dict]:
    """外包日志"""
    if task_id:
        sql = """
            SELECT index, task_id, ver_id, user_id, ver_path, info, created_at, data
            FROM outsource_log WHERE task_id = :task_id ORDER BY created_at DESC LIMIT :limit
        """
        params = {"task_id": task_id, "limit": limit}
    else:
        sql = """
            SELECT index, task_id, ver_id, user_id, ver_path, info, created_at, data
            FROM outsource_log ORDER BY created_at DESC LIMIT :limit
        """
        params = {"limit": limit}
    return _fetch_list(session, sql, params)


# ---------- 审片 / 发布 ----------


def list_schedule_review_type(session: Session) -> List[dict]:
    """审片类型"""
    sql = "SELECT id, name, short_name, color, sort, created_at, updated_at FROM schedule_review_type ORDER BY sort"
    return _fetch_list(session, sql)


def list_schedule_review(session: Session, project_id: str) -> List[dict]:
    """项目审片排期"""
    sql = """
        SELECT sprl.id, sprl.project_id, sprl.review_type_id, sprl.description, sprl.date, sprl.visibility, sprl.created_at, sprl.updated_at,
               srt.name as review_type_name, srt.short_name
        FROM schedule_project_review_link sprl
        LEFT JOIN schedule_review_type srt ON srt.id = sprl.review_type_id
        WHERE sprl.project_id = :project_id ORDER BY sprl.date NULLS LAST
    """
    return _fetch_list(session, sql, {"project_id": project_id})


def list_reviewed_info(session: Session, project_id: Optional[str] = None, limit: int = 200) -> List[dict]:
    """审片信息"""
    if project_id:
        sql = """
            SELECT id, name, project_id, comment, creator, created_at, updated_at, active
            FROM reviewed_info WHERE project_id = :project_id AND (active IS NULL OR active IS NOT FALSE) ORDER BY created_at DESC LIMIT :limit
        """
        params = {"project_id": project_id, "limit": limit}
    else:
        sql = """
            SELECT id, name, project_id, comment, creator, created_at, updated_at, active
            FROM reviewed_info WHERE (active IS NULL OR active IS NOT FALSE) ORDER BY created_at DESC LIMIT :limit
        """
        params = {"limit": limit}
    return _fetch_list(session, sql, params)


def list_custom_publish_type(session: Session) -> List[dict]:
    """自定义发布类型"""
    sql = "SELECT id, name, alias, type, path, has_version, created_at, updated_at, active FROM custom_publish_type WHERE (active IS NULL OR active IS NOT FALSE)"
    return _fetch_list(session, sql)


# ---------- 项目文件树 ----------


def list_project_file_tree(session: Session, type_filter: Optional[str] = None, limit: int = 500) -> List[dict]:
    """项目文件树"""
    if type_filter:
        sql = """
            SELECT id, folder_name, parent_id, is_root, created_at, updated_at, description, type
            FROM project_file_tree WHERE type = :type_filter ORDER BY folder_name LIMIT :limit
        """
        params = {"type_filter": type_filter, "limit": limit}
    else:
        sql = """
            SELECT id, folder_name, parent_id, is_root, created_at, updated_at, description, type
            FROM project_file_tree ORDER BY folder_name LIMIT :limit
        """
        params = {"limit": limit}
    return _fetch_list(session, sql, params)


# ---------- 评论、消息、反馈 ----------


def list_comments(session: Session, limit: int = 200) -> List[dict]:
    """评论列表"""
    sql = """
        SELECT id, comment, creator, created_at, updated_at, active
        FROM comment WHERE (active IS NULL OR active IS NOT FALSE) ORDER BY created_at DESC LIMIT :limit
    """
    return _fetch_list(session, sql, {"limit": limit})


def list_messages(session: Session, limit: int = 200) -> List[dict]:
    """消息列表"""
    sql = "SELECT id, message_type, message, creator, created_at, data FROM message ORDER BY created_at DESC LIMIT :limit"
    return _fetch_list(session, sql, {"limit": limit})


def list_customer_feedback(session: Session, project_id: Optional[str] = None, limit: int = 200) -> List[dict]:
    """客户反馈"""
    if project_id:
        sql = """
            SELECT id, feedback, creator, updated_by, date, created_at, updated_at, project_id, entity_id, active
            FROM customer_feedback WHERE project_id = :project_id AND (active IS NULL OR active IS NOT FALSE) ORDER BY date DESC LIMIT :limit
        """
        params = {"project_id": project_id, "limit": limit}
    else:
        sql = """
            SELECT id, feedback, creator, updated_by, date, created_at, updated_at, project_id, entity_id, active
            FROM customer_feedback WHERE (active IS NULL OR active IS NOT FALSE) ORDER BY date DESC LIMIT :limit
        """
        params = {"limit": limit}
    return _fetch_list(session, sql, params)


# ---------- 系统配置、新闻 ----------


def list_system_values(session: Session) -> List[dict]:
    """系统配置值"""
    sql = "SELECT id, name, alias, description, type, value, created_at, updated_at FROM system_value"
    return _fetch_list(session, sql)


def list_news(session: Session, limit: int = 100) -> List[dict]:
    """新闻列表"""
    sql = "SELECT id, index, news_type, created_at, data FROM news ORDER BY created_at DESC LIMIT :limit"
    return _fetch_list(session, sql, {"limit": limit})
