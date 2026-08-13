# Forge Storage - 本地文件系统实现
#
# 职责: 在本地磁盘/SMB 挂载盘符上落实 FileStorage 协议
# 场景: dev 用项目内 runtime/uploads/, prod 用 Windows 盘符 F:/ → TrueNAS SMB
# 可替换性: 业务持有 FileStorage 不持有本类, 未来换 S3FileStorage 零改

from __future__ import annotations

import shutil
import time
from io import BytesIO
from pathlib import Path, PurePosixPath
from typing import BinaryIO, Union

from forge_server.modules.storage.base import StorageError


class LocalFileStorage:
    """
    职责: 在 root 目录下管理文件, 接口符合 FileStorage 协议
    场景: 单机部署 / NAS 挂载盘符场景
    可替换性: 切对象存储时替换为 S3FileStorage, 调用方零感知
    """

    def __init__(self, root: Path, url_prefix: str = "/uploads"):
        self._root = Path(root).resolve()
        self._url_prefix = url_prefix.rstrip("/")

    # ============================================================
    # 内部: 路径安全
    # ============================================================

    def _resolve_safe(self, key: str) -> Path:
        """
        把业务 key 解析成绝对路径, 同时阻断路径遍历

        防御点:
          - 拒绝绝对路径 (key 以 / 或 盘符: 开头)
          - 拒绝 .. 段
          - 解析后必须仍在 root 子树内
        """
        if not key:
            raise StorageError("INVALID_KEY", "key 不能为空")
        # 统一用 posix 风格判断, Windows 反斜杠也归一
        posix_key = key.replace("\\", "/")
        if posix_key.startswith("/"):
            raise StorageError("INVALID_KEY", f"key 必须为相对路径: {key}")
        pure = PurePosixPath(posix_key)
        if pure.is_absolute() or any(part in ("..", "") for part in pure.parts):
            raise StorageError("INVALID_KEY", f"key 含非法字符: {key}")
        target = (self._root / posix_key).resolve()
        # resolve 后必须仍在 root 内 (防 symlink 跳出)
        try:
            target.relative_to(self._root)
        except ValueError:
            raise StorageError("INVALID_KEY", f"key 越界访问: {key}")
        return target

    # ============================================================
    # FileStorage 协议实现
    # ============================================================

    def save(self, key: str, data: Union[bytes, BinaryIO]) -> None:
        """
        原子写入: 先写 .tmp, 成功后 rename 到目标 key
        中断后只会留下 .tmp 残骸, 不会污染主文件
        """
        target = self._resolve_safe(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_suffix(target.suffix + ".tmp")
        try:
            if isinstance(data, (bytes, bytearray, memoryview)):
                with open(tmp, "wb") as f:
                    f.write(data)
            else:
                # 流式拷贝, OS 帮做 zero-copy 级别效率, 不吃 Python 内存
                with open(tmp, "wb") as f:
                    shutil.copyfileobj(data, f)
            # rename 是 POSIX/NTFS 原子操作 (同盘符内)
            tmp.replace(target)
        except OSError as exc:
            # 清理残骸, 失败不留半成品
            if tmp.exists():
                try:
                    tmp.unlink()
                except OSError:
                    pass
            raise StorageError("WRITE_FAILED", f"写入失败: {exc}") from exc

    def open(self, key: str) -> BinaryIO:
        target = self._resolve_safe(key)
        if not target.exists():
            raise StorageError("NOT_FOUND", f"文件不存在: {key}")
        try:
            return open(target, "rb")
        except OSError as exc:
            raise StorageError("READ_FAILED", f"读取失败: {exc}") from exc

    def delete(self, key: str) -> None:
        target = self._resolve_safe(key)
        if not target.exists():
            return  # 幂等: 不存在视为已删
        try:
            target.unlink()
        except OSError as exc:
            raise StorageError("DELETE_FAILED", f"删除失败: {exc}") from exc

    def exists(self, key: str) -> bool:
        try:
            return self._resolve_safe(key).exists()
        except StorageError:
            return False

    def url(self, key: str) -> str:
        # url 不需要做路径安全校验 (只是字符串拼接), 但保持一致性
        posix_key = key.replace("\\", "/").lstrip("/")
        return f"{self._url_prefix}/{posix_key}"

    def healthcheck(self) -> bool:
        """
        探针文件读写测试
        启动期调用; 失败则 main.py 阻断启动 (生产) 或降级 (dev)
        """
        probe_key = f".healthcheck/{int(time.time() * 1000)}.probe"
        try:
            self.save(probe_key, b"ok")
            with self.open(probe_key) as f:
                payload = f.read()
            self.delete(probe_key)
            return payload == b"ok"
        except (StorageError, OSError):
            return False

    # ============================================================
    # 扩展工具 (非 Protocol)
    # ============================================================

    @property
    def root(self) -> Path:
        return self._root
