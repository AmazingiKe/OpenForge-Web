# Forge Asset Module - Constants
# 职责：资产大类枚举、默认标签组、扫描规则常量的唯一住所
# 场景：models 校验 / scan_service 目录解析 / seed 预置标签组
# 可替换性：新增大类 / 标签组只改本文件

from typing import List, TypedDict

# ==================== 资产大类 ====================

# 资产大类受控词表（= 旧项目 assets/ 下的一级目录名，与前端 shared/constants/asset.ts 对齐）
ASSET_CATEGORIES: tuple[str, ...] = ("chr", "env", "prp")

# ==================== 扫描规则 ====================

# 成品目录名（一条资产记录 = 一个有文件的 _latest 目录）
SCAN_LATEST_DIR = "_latest"

# 预览图目录名（取最新版本子目录下的第一张图片作缩略图）
SCAN_REVIEW_DIR = "_review"

# 提交信息文件（GBK 编码，三行：版本 / 提交时间 / 路径）
SCAN_INFO_FILE = "info.txt"

# 遍历时跳过的目录前缀（_pub 空壳 / _review / _latest 自身等下划线目录在各层单独处理）
SCAN_SKIP_PREFIX = "_"

# 缩略图候选扩展名（按序取第一张）
SCAN_THUMBNAIL_EXTS = (".png", ".jpg", ".jpeg")

# 单次扫描默认时间预算（秒）：超时停止并标记 partial，不梭哈整棵树
SCAN_DEFAULT_BUDGET_SEC = 120

# 缩略图压缩参数：长边像素 / webp 质量（_review 原图动辄数 MB，必须压过再入库）
THUMBNAIL_MAX_EDGE = 512
THUMBNAIL_QUALITY = 80

# ==================== 默认标签组 ====================


class _DefaultTagGroupDict(TypedDict):
    id: str
    name: str
    icon: str
    sort: int


# 预置标签组（is_group=True 的父节点；标签本体由用户在设置页自建）
# id 与前端 mock 保持一致，icon 存 lucide 图标名
DEFAULT_TAG_GROUPS: List[_DefaultTagGroupDict] = [
    {"id": "grp-material", "name": "材质", "icon": "Gem", "sort": 10},
    {"id": "grp-style", "name": "风格", "icon": "Palette", "sort": 20},
    {"id": "grp-environment", "name": "环境", "icon": "Trees", "sort": 30},
    {"id": "grp-usage", "name": "用途", "icon": "Wrench", "sort": 40},
]
