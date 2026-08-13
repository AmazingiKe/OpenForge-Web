# Forge Storage - 图片处理流水线
#
# 职责: 头像 / 缩略图等用户上传图片的服务端处理 (MIME 嗅探 + resize + 格式归一)
# 场景: avatar 上传路由调用; 未来可扩展为通用 thumbnail service
# 可替换性: Pillow 实现, 未来需 GPU 加速可换 OpenCV / Wand, 接口保持

from __future__ import annotations

import hashlib
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

from forge_server.modules.storage.base import StorageError


# Pillow 识别名 → 标准 MIME (用于服务端"实际内容"判定, 不信前端 Content-Type)
_PIL_FORMAT_TO_MIME = {
    "JPEG": "image/jpeg",
    "PNG": "image/png",
    "WEBP": "image/webp",
    "GIF": "image/gif",
    "BMP": "image/bmp",
    "TIFF": "image/tiff",
}


def sniff_image_mime(raw: bytes) -> str:
    """
    通过 Pillow 解析头部识别实际 MIME, 不信前端 Content-Type
    防御场景: 攻击者把 .exe 改名 .jpg 上传

    Returns:
        标准 MIME 字符串, 例如 "image/jpeg"
    Raises:
        StorageError("INVALID_IMAGE"): 非图片或 Pillow 无法识别
    """
    try:
        with Image.open(BytesIO(raw)) as im:
            fmt = (im.format or "").upper()
    except (UnidentifiedImageError, OSError) as exc:
        raise StorageError("INVALID_IMAGE", f"无法识别为图片: {exc}") from exc

    mime = _PIL_FORMAT_TO_MIME.get(fmt)
    if not mime:
        raise StorageError("INVALID_IMAGE", f"不支持的图片格式: {fmt}")
    return mime


def process_avatar(raw: bytes, *, output_size: int, quality: int) -> bytes:
    """
    头像处理: 居中裁剪正方形 → 缩放到 output_size → 转 webp

    步骤:
      1. ImageOps.exif_transpose 修正手机拍摄的旋转 EXIF
      2. fit() 等比缩放 + 居中裁剪到目标方图
      3. 转 RGB (webp 不支持 P 模式 alpha 全保留, RGBA 保留透明通道)
      4. webp 输出, quality 控制体积/画质平衡

    Returns:
        webp 二进制
    Raises:
        StorageError: 图片损坏 / 处理失败
    """
    try:
        with Image.open(BytesIO(raw)) as im:
            # 修正手机拍摄的 EXIF 旋转
            im = ImageOps.exif_transpose(im)
            # 等比缩放 + 居中裁剪到 output_size x output_size
            im = ImageOps.fit(im, (output_size, output_size), method=Image.LANCZOS)
            # 保留 alpha (PNG/GIF 透明背景), 其他模式转 RGB
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGBA" if "A" in im.mode else "RGB")

            buf = BytesIO()
            im.save(buf, format="WEBP", quality=quality, method=6)
            return buf.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise StorageError("IMAGE_PROCESS_FAILED", f"图片处理失败: {exc}") from exc


def process_thumbnail(raw: bytes, *, max_edge: int, quality: int) -> bytes:
    """
    通用缩略图处理: 保持宽高比缩小到长边 max_edge → 转 webp

    与 process_avatar 的区别: 不裁剪, 只等比缩小 (原图小于 max_edge 时不放大)

    Returns:
        webp 二进制
    Raises:
        StorageError: 图片损坏 / 处理失败
    """
    try:
        with Image.open(BytesIO(raw)) as im:
            im = ImageOps.exif_transpose(im)
            # 等比缩小到长边不超过 max_edge (thumbnail 原地修改且不放大)
            im.thumbnail((max_edge, max_edge), Image.LANCZOS)
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGBA" if "A" in im.mode else "RGB")

            buf = BytesIO()
            im.save(buf, format="WEBP", quality=quality, method=6)
            return buf.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise StorageError("IMAGE_PROCESS_FAILED", f"缩略图处理失败: {exc}") from exc


def short_hash(data: bytes, length: int = 8) -> str:
    """
    内容指纹的短哈希, 用于文件名防冲突 (非加密用途)
    同内容输出同哈希 → 天然去重 + 浏览器缓存友好
    """
    return hashlib.sha1(data).hexdigest()[:length]
