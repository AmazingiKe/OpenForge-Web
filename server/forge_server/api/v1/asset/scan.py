# Forge API - Asset Module - Scan Router
# 旧项目 NAS 扫描入库（同步执行，带总时间预算）+ 扫描根路径配置 CRUD
# 扫描/读配置：登录即可；改配置：对齐系统配置归 SETTINGS.EDIT

import uuid
from pathlib import Path
from typing import List

from fastapi import Depends, HTTPException
from sqlmodel import Session, select

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.asset.models import AssetScanRoot
from forge_server.modules.asset.scan_service import scan_multiple_roots
from forge_server.modules.asset.schemas import (
    AssetScanRequest,
    AssetScanResponse,
    AssetScanRootCreate,
    AssetScanRootResponse,
    AssetScanRootUpdate,
)
from forge_server.modules.storage.base import FileStorage
from forge_server.modules.storage.deps import get_storage

router = guarded_router("SETTINGS", label="系统设置")

# 扫描预算上限（秒）：防止误传超大预算长期占住请求线程
SCAN_BUDGET_MAX_SEC = 600


# ==================== 扫描 ====================


@router.post("/scan", response_model=AssetScanResponse, auth_only=True)
def scan_assets(
    payload: AssetScanRequest,
    session: Session = Depends(get_session),
    storage: FileStorage = Depends(get_storage),
):
    """扫描旧项目资产入库

    - root_path 传了 → 只扫这一条（一次性，不要求已登记为扫描根）
    - root_path 缺省 → 扫全部启用中的扫描根配置
    - 每条根自动识别：本身是项目（含 assets/）或父目录（其下多个项目）
    - 总预算超时即停，未扫到的项目标 partial；重扫幂等
    """
    if payload.budget_sec <= 0 or payload.budget_sec > SCAN_BUDGET_MAX_SEC:
        raise HTTPException(
            status_code=400,
            detail=f"budget_sec 须在 1-{SCAN_BUDGET_MAX_SEC} 之间",
        )

    if payload.root_path:
        root_paths = [payload.root_path]
        if not Path(payload.root_path).is_dir():
            raise HTTPException(status_code=400, detail=f"目录不存在或不可访问: {payload.root_path}")
    else:
        roots = session.exec(
            select(AssetScanRoot).where(AssetScanRoot.is_active == True)  # noqa: E712
        ).all()
        if not roots:
            raise HTTPException(status_code=400, detail="未配置任何启用中的扫描根路径")
        root_paths = [r.path for r in roots]

    summaries = scan_multiple_roots(
        root_paths=root_paths,
        budget_sec=payload.budget_sec,
        session=session,
        storage=storage,
    )
    return AssetScanResponse(projects=summaries)


# ==================== 扫描根配置 ====================


@router.get("/scan-roots", response_model=List[AssetScanRootResponse], auth_only=True)
def list_scan_roots(session: Session = Depends(get_session)):
    """扫描根路径列表"""
    return session.exec(select(AssetScanRoot).order_by(AssetScanRoot.path)).all()  # type: ignore[arg-type]


@router.post("/scan-roots", response_model=AssetScanRootResponse)
def create_scan_root(payload: AssetScanRootCreate, session: Session = Depends(get_session)):
    """登记扫描根路径（路径唯一；此处只做存在性提示不阻断——NAS 断连时也允许先登记）"""
    existing = session.exec(
        select(AssetScanRoot).where(AssetScanRoot.path == payload.path)
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="该路径已登记")

    root = AssetScanRoot(
        id=str(uuid.uuid4()),
        path=payload.path,
        note=payload.note,
    )
    session.add(root)
    session.commit()
    session.refresh(root)
    return root


@router.put("/scan-roots/{root_id}", response_model=AssetScanRootResponse)
def update_scan_root(root_id: str, payload: AssetScanRootUpdate, session: Session = Depends(get_session)):
    root = session.get(AssetScanRoot, root_id)
    if not root:
        raise HTTPException(status_code=404, detail="扫描根未找到")

    update_data = payload.model_dump(exclude_unset=True)
    if "path" in update_data:
        duplicate = session.exec(
            select(AssetScanRoot).where(AssetScanRoot.path == update_data["path"])
        ).first()
        if duplicate and duplicate.id != root_id:
            raise HTTPException(status_code=409, detail="该路径已登记")

    for key, value in update_data.items():
        setattr(root, key, value)

    session.add(root)
    session.commit()
    session.refresh(root)
    return root


@router.delete("/scan-roots/{root_id}")
def delete_scan_root(root_id: str, session: Session = Depends(get_session)):
    """删除扫描根配置（已入库的资产记录不受影响）"""
    root = session.get(AssetScanRoot, root_id)
    if not root:
        raise HTTPException(status_code=404, detail="扫描根未找到")
    session.delete(root)
    session.commit()
    return {"message": "删除成功"}
