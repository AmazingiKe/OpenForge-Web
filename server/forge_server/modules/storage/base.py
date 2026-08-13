# Forge Storage - 抽象接口
#
# 职责: 定义文件存储的最小契约 (save/open/delete/url/healthcheck)
# 场景: 任何业务模块持有 FileStorage, 不感知底层实现
# 可替换性: 同接口可在 LocalFileStorage / S3FileStorage / OSSFileStorage 间替换

from __future__ import annotations

from typing import BinaryIO, Protocol, Union


class StorageError(Exception):
    """存储层业务异常基类: 由路由层统一转 HTTPException"""

    def __init__(self, code: str, message: str):
        self.code = code
        self.message = message
        super().__init__(message)


class FileStorage(Protocol):
    """
    文件存储抽象

    key 约定:
      - 相对路径, 不含前缀斜杠, 例 "avatars/u_xxx/abc.webp"
      - 同时驱动磁盘路径 (UPLOAD_ROOT + key) 和 URL (UPLOAD_URL_PREFIX + key)
      - 实现方必须校验 key 不含 ".." 等路径遍历字符
    """

    def save(self, key: str, data: Union[bytes, BinaryIO]) -> None:
        """原子写入: 先写临时文件, 成功后 rename 到目标 key, 避免半成品"""
        ...

    def open(self, key: str) -> BinaryIO:
        """以二进制只读模式打开, 调用方负责 close"""
        ...

    def delete(self, key: str) -> None:
        """删除文件; key 不存在视为成功 (幂等)"""
        ...

    def exists(self, key: str) -> bool:
        """判断 key 是否存在"""
        ...

    def url(self, key: str) -> str:
        """生成访问 URL (相对路径, 不含域名)"""
        ...

    def healthcheck(self) -> bool:
        """探活: 探针文件读写测试, 返回 True 表示存储可用"""
        ...
