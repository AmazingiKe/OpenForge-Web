# Forge Storage - FastAPI 依赖注入
#
# 职责: 提供 get_storage 依赖, 业务路由通过它拿 FileStorage 实例
# 场景: 路由函数签名 storage: FileStorage = Depends(get_storage)
# 可替换性: 切对象存储时只需改本文件的工厂逻辑

from functools import lru_cache

from forge_server.core.config import config
from forge_server.modules.storage.base import FileStorage
from forge_server.modules.storage.local import LocalFileStorage


@lru_cache(maxsize=1)
def get_storage() -> FileStorage:
    """
    全局唯一 FileStorage 实例 (进程级)
    当前实现: 本地磁盘 / SMB 挂载盘符
    """
    return LocalFileStorage(root=config.UPLOAD_ROOT, url_prefix=config.UPLOAD_URL_PREFIX)
