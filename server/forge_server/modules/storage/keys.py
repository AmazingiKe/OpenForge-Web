# Forge Storage - 存储 key 布局策略 (唯一住所)
#
# 职责: 全 forge 上传文件的物理 key 布局只在此定义; 业务一律调 builder, 禁止手拼路径
# 场景: 头像 / 附件 / 交付包 / 媒体 等所有落盘资源
# 可替换性: taxonomy 改动只动本文件, 存取机制 (FileStorage) 不感知
# 设计: 机制(FileStorage 存取) vs 策略(本文件路径布局) 分离
#   顶层两域 (受控词表, 不允许冒野路径):
#     system   = 平台/账号级    system/<entity>/<id>/<category>/<file>
#     business = 业务域产物      business/<domain>/<id>/<category>/<file>
#   归属 id 在前: 同一实体所有资产聚在自己目录下, 删实体 = 删一个目录, 清理最干净

from __future__ import annotations

# 顶层域受控词表
_SCOPE_SYSTEM = "system"
_SCOPE_BUSINESS = "business"

# 我们生成并托管的 key 前缀 (含历史 avatars/); 清理删除只动这些, 防误删外部 network url
_MANAGED_PREFIXES = (f"{_SCOPE_SYSTEM}/", f"{_SCOPE_BUSINESS}/", "avatars/")


def avatar_key(owner_id: str, fingerprint: str, ts: int) -> str:
    # 用户头像: system/users/<user_id>/avatars/<ts>_<hash>.webp
    # 时间戳指纹做文件名 → 内容变 URL 变, 天然支持浏览器永久缓存
    return f"{_SCOPE_SYSTEM}/users/{owner_id}/avatars/{ts}_{fingerprint}.webp"


def business_key(domain: str, owner_id: str, category: str, filename: str) -> str:
    # 业务产物: business/<domain>/<owner_id>/<category>/<filename>
    return f"{_SCOPE_BUSINESS}/{domain}/{owner_id}/{category}/{filename}"


def is_managed_key(key: str | None) -> bool:
    # 是否由我们生成并托管 (可安全清理物理文件); 外部 network url 等返回 False
    if not key:
        return False
    return key.startswith(_MANAGED_PREFIXES)
