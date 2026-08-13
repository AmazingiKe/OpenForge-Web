# Forge API - Account / Avatar
#
# 职责: 当前用户头像上传 / 删除
# 场景:
#   - POST   /api/v1/account/avatar  multipart upload, 服务端 Pillow 处理后落盘
#   - DELETE /api/v1/account/avatar  恢复默认头像 (清 user.avatar key)
# 可替换性: 路由仅做编排, 落盘走 FileStorage 协议, 切对象存储无需改本文件

from __future__ import annotations

import time

from fastapi import Depends, File, HTTPException, UploadFile, status
from sqlmodel import Session

from forge_server.core.config import config
from forge_server.core.database import get_session
from forge_server.modules.auth.deps import get_current_user
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.organization.models import User
from forge_server.modules.storage.base import FileStorage, StorageError
from forge_server.modules.storage.deps import get_storage
from forge_server.modules.storage.image_processor import (
    process_avatar,
    short_hash,
    sniff_image_mime,
)
from forge_server.modules.storage.keys import avatar_key, is_managed_key

# v4 开放模式: 个人态数据, 全路由 auth_only, 不挂权限码
router = guarded_router()


# ============================================================
# 上传
# ============================================================


@router.post("/avatar")
def upload_my_avatar(
    file: UploadFile = File(..., description="头像图片 (jpg/png/webp/gif), 最大 5MB"),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
    storage: FileStorage = Depends(get_storage),
) -> dict:
    """
    上传当前用户头像

    流水线: 大小校验 → MIME 嗅探 → Pillow resize/转 webp → 原子写盘 → 更新 user.avatar → 清旧文件
    """
    # 1. 大小校验 (UploadFile.size 由 starlette 提供; 兜底再读 bytes 长度)
    raw = file.file.read()
    if len(raw) == 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "文件为空")
    if len(raw) > config.AVATAR_MAX_BYTES:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"文件超过上限 {config.AVATAR_MAX_BYTES // 1024 // 1024} MB",
        )

    # 2. MIME 嗅探 (服务端实际识别, 不信前端 Content-Type)
    try:
        actual_mime = sniff_image_mime(raw)
    except StorageError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, exc.message)
    if actual_mime not in config.AVATAR_ALLOWED_MIME:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            f"不支持的图片类型: {actual_mime}",
        )

    # 3. Pillow 处理 (resize → webp)
    try:
        processed = process_avatar(
            raw,
            output_size=config.AVATAR_OUTPUT_SIZE,
            quality=config.AVATAR_OUTPUT_QUALITY,
        )
    except StorageError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, exc.message)

    # 4. 生成 key: 布局策略收归 storage.keys, 此处只提供 owner/指纹/时间戳
    #    时间戳保有序便于排查; 短哈希基于"处理后内容"防同秒冲突且天然支持浏览器缓存
    fingerprint = short_hash(processed)
    timestamp = int(time.time())
    new_key = avatar_key(str(user.id), fingerprint, timestamp)

    # 5. 原子写盘
    try:
        storage.save(new_key, processed)
    except StorageError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, exc.message)

    # 6. 旧头像 key 留作清理目标 (新 key 写完再删, 失败也不影响新头像生效)
    old_key = user.avatar
    user.avatar = new_key
    session.add(user)
    session.commit()
    session.refresh(user)

    # 7. 清旧文件 (best-effort, 失败仅记录)
    if old_key and old_key != new_key:
        try:
            # 只清理我们托管的 key, 避免外部塞进 user.avatar 的 network url 误删
            if is_managed_key(old_key):
                storage.delete(old_key)
        except StorageError:
            # 不阻塞用户响应; 后台 GC 可周期清理孤儿
            pass

    return {
        "avatar": new_key,
        "url": storage.url(new_key),
        "size": len(processed),
    }


# ============================================================
# 删除 (恢复默认)
# ============================================================


@router.delete("/avatar")
def delete_my_avatar(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
    storage: FileStorage = Depends(get_storage),
) -> dict:
    """
    删除当前用户头像; 清空 user.avatar key, 物理文件软清理 (best-effort)
    """
    old_key = user.avatar
    user.avatar = None
    session.add(user)
    session.commit()

    if is_managed_key(old_key):
        try:
            storage.delete(old_key)
        except StorageError:
            pass  # 不阻塞响应

    return {"avatar": None}
