# Forge Asset Module - Scan Service
# 职责：按旧项目目录规范扫描 NAS，把成品资产解析入库（幂等 upsert）
# 场景：POST /asset/scan 同步调用
# 规则（P:\lnpv2604 勘察结论）：
#   - 结构：<root>\assets\<category>\<asset_name>\<step>\<detail>\_latest\
#   - 成品认 _latest（_pub 是空壳）；v00x / wip / metadata 等中间产物跳过
#   - info.txt 为 GBK 编码，含版本号与提交时间
#   - 缩略图取 _review\<最新版本>\ 下第一张图片，复制进 storage 托管
#   - 时间预算超时即停，结果标 partial，不梭哈整棵树

import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Optional

from sqlmodel import Session, select

from forge_core.logger import logger
from forge_server.modules.asset.constants import (
    ASSET_CATEGORIES,
    SCAN_INFO_FILE,
    SCAN_LATEST_DIR,
    SCAN_REVIEW_DIR,
    SCAN_SKIP_PREFIX,
    SCAN_THUMBNAIL_EXTS,
    THUMBNAIL_MAX_EDGE,
    THUMBNAIL_QUALITY,
)
from forge_server.modules.asset.models import AssetItem, AssetProject
from forge_server.modules.storage.base import FileStorage, StorageError
from forge_server.modules.storage.image_processor import process_thumbnail
from forge_server.modules.storage.keys import business_key, is_managed_key


def _parse_info_txt(latest_dir: Path) -> tuple[Optional[str], Optional[str]]:
    """解析 _latest/info.txt（GBK）→ (version, published_at)；缺失或解析失败返回 (None, None)"""
    info_path = latest_dir / SCAN_INFO_FILE
    if not info_path.is_file():
        return None, None

    version: Optional[str] = None
    published_at: Optional[str] = None
    try:
        text = info_path.read_text(encoding="gbk", errors="replace")
    except OSError:
        return None, None

    for line in text.splitlines():
        # 行形如 "内部提交版本：v001" / "提交时间：2026-05-08 18:06:54"（全角冒号）
        if "：" in line:
            key, _, value = line.partition("：")
        else:
            key, _, value = line.partition(":")
        key = key.strip()
        value = value.strip()
        if "版本" in key and value:
            version = value
        if "时间" in key and value:
            published_at = value

    return version, published_at


def _collect_formats(latest_dir: Path) -> Optional[str]:
    """收集成品格式：顶层文件扩展名 + 顶层子目录名（如 tex），逗号连接；空返回 None

    跳过隐藏项（. 开头，如 .mayaSwatches）与系统垃圾文件（Thumbs.db）
    """
    formats: set[str] = set()
    for entry in latest_dir.iterdir():
        if entry.name.startswith("."):
            continue
        if entry.name.lower() == "thumbs.db":
            continue
        if entry.is_file():
            ext = entry.suffix.lstrip(".").lower()
            if ext and entry.name != SCAN_INFO_FILE:
                formats.add(ext)
        if entry.is_dir():
            formats.add(entry.name.lower())
    if not formats:
        return None
    return ",".join(sorted(formats))


def _find_review_image(detail_dir: Path) -> Optional[Path]:
    """取 _review 下最新版本子目录里的第一张图片；无则 None"""
    review_dir = detail_dir / SCAN_REVIEW_DIR
    if not review_dir.is_dir():
        return None

    version_dirs = sorted(
        [d for d in review_dir.iterdir() if d.is_dir()],
        key=lambda d: d.name,
        reverse=True,
    )
    for version_dir in version_dirs:
        for entry in sorted(version_dir.iterdir()):
            if entry.is_file() and entry.suffix.lower() in SCAN_THUMBNAIL_EXTS:
                return entry
    return None


def _copy_thumbnail(storage: FileStorage, asset_id: str, image_path: Path) -> Optional[str]:
    """把 NAS 预览图压成 512px webp 后入 storage 托管，返回 key；失败返回 None（不阻断扫描）

    _review 原图动辄数 MB，直接入库会拖垮网格加载，必须压过
    """
    key = business_key("asset", asset_id, "thumbnails", f"{image_path.stem}.webp")
    try:
        raw = image_path.read_bytes()
        compressed = process_thumbnail(raw, max_edge=THUMBNAIL_MAX_EDGE, quality=THUMBNAIL_QUALITY)
        storage.save(key, compressed)
        return key
    except (OSError, StorageError) as exc:
        logger.warning("Asset 缩略图处理失败 %s: %s", image_path, exc)
        return None


def _latest_has_payload(latest_dir: Path) -> bool:
    """_latest 里除 info.txt 外必须有实际成品（文件或子目录）才算有效发布"""
    for entry in latest_dir.iterdir():
        if entry.name == SCAN_INFO_FILE:
            continue
        return True
    return False


def expand_scan_root(root_path: str) -> list[Path]:
    """把一条扫描根展开成项目目录列表（自动识别结构）

    - 路径下有 assets/ 子目录 → 本身就是项目根，返回 [自身]
    - 否则 → 视为父目录，返回其下所有含 assets/ 的一级子目录（归档盘场景）
    - 都不满足 → 空列表
    """
    root = Path(root_path)
    if not root.is_dir():
        return []

    if (root / "assets").is_dir():
        return [root]

    projects: list[Path] = []
    for child in sorted(root.iterdir()):
        if not child.is_dir():
            continue
        if child.name.startswith(SCAN_SKIP_PREFIX):
            continue
        if (child / "assets").is_dir():
            projects.append(child)
    return projects


def scan_multiple_roots(
    root_paths: list[str],
    budget_sec: int,
    session: Session,
    storage: FileStorage,
) -> list[dict]:
    """扫描多条根路径（自动展开项目），总预算全局共享，用完即停"""
    started = time.monotonic()
    deadline = started + budget_sec

    summaries: list[dict] = []
    for root_path in root_paths:
        projects = expand_scan_root(root_path)
        if not projects:
            summaries.append({
                "project_code": Path(root_path).name,
                "created": 0, "updated": 0, "skipped": 0,
                "partial": False, "elapsed_sec": 0.0,
                "errors": [f"路径无效或不含旧项目结构: {root_path}"],
            })
            continue

        for project_dir in projects:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                summaries.append({
                    "project_code": project_dir.name,
                    "created": 0, "updated": 0, "skipped": 0,
                    "partial": True, "elapsed_sec": 0.0,
                    "errors": ["总预算耗尽，未扫描"],
                })
                continue
            summaries.append(scan_project_assets(
                root_path=str(project_dir),
                budget_sec=int(remaining) + 1,
                session=session,
                storage=storage,
            ))

    return summaries


def scan_project_assets(
    root_path: str,
    budget_sec: int,
    session: Session,
    storage: FileStorage,
) -> dict:
    """扫描一个旧项目根目录的 assets 区，幂等 upsert 到 asset_items

    返回摘要：created / updated / skipped / errors / partial / elapsed_sec
    """
    root = Path(root_path)
    assets_root = root / "assets"
    project_code = root.name

    started = time.monotonic()
    deadline = started + budget_sec

    created = 0
    updated = 0
    skipped = 0
    errors: list[str] = []
    partial = False

    for category in ASSET_CATEGORIES:
        category_dir = assets_root / category
        if not category_dir.is_dir():
            continue

        for asset_dir in sorted(category_dir.iterdir()):
            if partial:
                break
            if not asset_dir.is_dir():
                continue
            if asset_dir.name.startswith(SCAN_SKIP_PREFIX):
                continue

            if time.monotonic() > deadline:
                partial = True
                break

            try:
                result = _scan_single_asset(
                    session=session,
                    storage=storage,
                    project_code=project_code,
                    category=category,
                    asset_dir=asset_dir,
                )
                created += result["created"]
                updated += result["updated"]
                skipped += result["skipped"]
            except Exception as exc:
                errors.append(f"{category}/{asset_dir.name}: {exc}")
                logger.warning("Asset 扫描单资产失败 %s: %s", asset_dir, exc)

    _upsert_project(session, project_code, str(root))

    session.commit()
    elapsed = round(time.monotonic() - started, 2)

    summary = {
        "project_code": project_code,
        "created": created,
        "updated": updated,
        "skipped": skipped,
        "partial": partial,
        "elapsed_sec": elapsed,
        "errors": errors,
    }
    logger.info("Asset 扫描完成 %s: %s", project_code, summary)
    return summary


def _upsert_project(session: Session, project_code: str, root_path: str) -> None:
    """扫描时登记来源项目：新项目插入（name 初始 = code），已存在只刷路径和扫描时间，不覆盖人工改的展示名"""
    existing = session.exec(
        select(AssetProject).where(AssetProject.code == project_code)
    ).first()
    if existing:
        existing.root_path = root_path
        existing.last_scanned_at = datetime.now()
        session.add(existing)
    else:
        session.add(AssetProject(
            id=str(uuid.uuid4()),
            code=project_code,
            name=project_code,
            root_path=root_path,
            last_scanned_at=datetime.now(),
        ))


def _scan_single_asset(
    session: Session,
    storage: FileStorage,
    project_code: str,
    category: str,
    asset_dir: Path,
) -> dict:
    """遍历单个资产目录下所有 <step>/<detail>/_latest，逐条 upsert"""
    created = 0
    updated = 0
    skipped = 0

    for step_dir in sorted(asset_dir.iterdir()):
        if not step_dir.is_dir():
            continue
        if step_dir.name.startswith(SCAN_SKIP_PREFIX):
            continue

        for detail_dir in sorted(step_dir.iterdir()):
            if not detail_dir.is_dir():
                continue
            if detail_dir.name.startswith(SCAN_SKIP_PREFIX):
                continue

            latest_dir = detail_dir / SCAN_LATEST_DIR
            if not latest_dir.is_dir():
                skipped += 1
                continue
            if not _latest_has_payload(latest_dir):
                skipped += 1
                continue

            version, published_at = _parse_info_txt(latest_dir)
            formats = _collect_formats(latest_dir)

            existing = session.exec(
                select(AssetItem).where(
                    AssetItem.project_code == project_code,
                    AssetItem.category == category,
                    AssetItem.name == asset_dir.name,
                    AssetItem.pipeline_step == step_dir.name,
                    AssetItem.step_detail == detail_dir.name,
                )
            ).first()

            if existing:
                asset_id = existing.id
            else:
                asset_id = str(uuid.uuid4())

            # 缩略图：已是压缩产物（.webp）就复用；否则（首扫 / 旧原图 key）重新生成并清理旧文件
            thumbnail_key: Optional[str] = None
            if existing and existing.thumbnail_key and existing.thumbnail_key.endswith(".webp"):
                thumbnail_key = existing.thumbnail_key
            else:
                image_path = _find_review_image(detail_dir)
                if image_path:
                    thumbnail_key = _copy_thumbnail(storage, asset_id, image_path)
                if existing and existing.thumbnail_key and is_managed_key(existing.thumbnail_key):
                    # 旧原图 key 已被 webp 取代，删物理文件防止存储堆积
                    try:
                        storage.delete(existing.thumbnail_key)
                    except StorageError:
                        pass

            if existing:
                existing.version = version
                existing.published_at = published_at
                existing.latest_dir = str(latest_dir)
                existing.formats = formats
                existing.thumbnail_key = thumbnail_key
                session.add(existing)
                updated += 1
            else:
                session.add(AssetItem(
                    id=asset_id,
                    name=asset_dir.name,
                    category=category,
                    pipeline_step=step_dir.name,
                    step_detail=detail_dir.name,
                    project_code=project_code,
                    version=version,
                    published_at=published_at,
                    latest_dir=str(latest_dir),
                    thumbnail_key=thumbnail_key,
                    formats=formats,
                    source="scan",
                ))
                created += 1

    return {"created": created, "updated": updated, "skipped": skipped}
