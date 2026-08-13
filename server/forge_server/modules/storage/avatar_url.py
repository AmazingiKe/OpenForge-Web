# Forge Storage - 头像 URL 解析
#
# 职责: 把 user.avatar 存储值统一解析成前端可直接 <img src> 的 URL
# 场景: 所有返回 avatar 的响应 schema (CurrentUserResponse / UserResponse / VendorResponse)
# 可替换性: URL 前缀来自 config.UPLOAD_URL_PREFIX; 切对象存储只需改 URL 生成策略
# 为何独立: avatar 存的是裸 key (avatars/xxx.webp), 前端需要 /uploads/... 绝对路径;
#          唯一住所避免 5 处 schema 各拼各的前缀

from __future__ import annotations

from forge_server.core.config import config


def resolve_avatar_url(avatar: str | None) -> str | None:
    # 空值: 无头像, 前端回落 boring-avatars 确定性 SVG
    if not avatar:
        return None
    # 兼容历史: 已是完整 URL (network url) 或绝对路径 (/uploads/...) → 原样返回
    if avatar.startswith(("http://", "https://", "/")):
        return avatar
    # 否则视为存储 key → 拼成 /uploads/... 可访问 URL
    prefix = config.UPLOAD_URL_PREFIX.rstrip("/")
    key = avatar.replace("\\", "/").lstrip("/")
    return f"{prefix}/{key}"
