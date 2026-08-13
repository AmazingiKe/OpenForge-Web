# Forge Storage Module - 文件存储抽象层
#
# 职责: 屏蔽底层存储介质 (本地磁盘 / SMB / S3 / OSS), 业务代码只认 FileStorage 接口
# 场景: 头像 / 附件 / 视频 / 项目交付包
# 可替换性: LocalFileStorage (MVP) → S3FileStorage / OSSFileStorage (未来), 业务零改

from forge_server.modules.storage.base import FileStorage, StorageError
from forge_server.modules.storage.local import LocalFileStorage
from forge_server.modules.storage.avatar_url import resolve_avatar_url
from forge_server.modules.storage.keys import (
    avatar_key,
    business_key,
    is_managed_key,
)

__all__ = [
    "FileStorage",
    "StorageError",
    "LocalFileStorage",
    "resolve_avatar_url",
    "avatar_key",
    "business_key",
    "is_managed_key",
]
