# Forge AdFlow Module - Constants
# 业务常量定义（phase 枚举、系统默认标签）
# 职责：集中管理魔法值，避免硬编码散落
# 场景：models / schemas / seed 共用
# 可替换性：迁移到 forge PipelineStep 时，DEFAULT_TAGS 转为 PipelineStep 树初始化数据

import enum
from typing import List, TypedDict


class AdFlowPhase(str, enum.Enum):
    """广告制作 4 阶段 + 自定义槽位"""
    CREATIVE = "creative"            # 创意
    PREPRODUCTION = "preproduction"  # 前期
    PRODUCTION = "production"        # 拍摄/制作
    POSTPRODUCTION = "postproduction"  # 后期
    CUSTOM = "custom"                # 自定义（老板临时加的）


class AdFlowProjectType(str, enum.Enum):
    """项目类型（与老板 HTML 字面值严格对齐）"""
    LIVE_ACTION = "live-action"      # 实拍 + 后期
    CG = "cg"                        # CG 动画
    COMMON = "common"                # 跨类型通用（标签专用，项目不会用）


class _DefaultTagDict(TypedDict):
    id: str
    name: str
    color: str
    phase: str
    code: str
    icon: str
    sort: int
    project_type: str


# 系统默认标签：实拍 14 + CG 13 = 27 条
# 与老板 HTML 的 allTagsDef / cgTagsDef 一一对应（id / phase / 颜色一致）
# is_system 由 seed 层统一标记 True，前端不可删除
DEFAULT_TAGS: List[_DefaultTagDict] = [
    # =========================================================================
    # 实拍 + 后期（live-action）
    # =========================================================================
    {"id": "creative",      "name": "创意脚本",  "code": "创意", "color": "#94a3b8", "phase": "creative",       "icon": "💡", "sort": 1,  "project_type": "live-action"},
    {"id": "concept",       "name": "概念提案",  "code": "创意", "color": "#64748b", "phase": "creative",       "icon": "📑", "sort": 2,  "project_type": "live-action"},
    {"id": "storyboard",    "name": "导演分镜",  "code": "前期", "color": "#a8a29e", "phase": "preproduction",  "icon": "🎬", "sort": 3,  "project_type": "live-action"},
    {"id": "casting",       "name": "演员/模特", "code": "前期", "color": "#78716c", "phase": "preproduction",  "icon": "👤", "sort": 4,  "project_type": "live-action"},
    {"id": "location",      "name": "场地堪景",  "code": "前期", "color": "#57534e", "phase": "preproduction",  "icon": "📍", "sort": 5,  "project_type": "live-action"},
    {"id": "preproduction", "name": "前期筹备",  "code": "前期", "color": "#44403c", "phase": "preproduction",  "icon": "📋", "sort": 6,  "project_type": "live-action"},
    {"id": "shooting",      "name": "拍摄执行",  "code": "拍摄", "color": "#3f3f46", "phase": "production",     "icon": "🎥", "sort": 7,  "project_type": "live-action"},
    {"id": "cgi",           "name": "特效/CGI",  "code": "后期", "color": "#52525b", "phase": "postproduction", "icon": "✨", "sort": 8,  "project_type": "live-action"},
    {"id": "postproduction","name": "后期制作",  "code": "后期", "color": "#3f3f46", "phase": "postproduction", "icon": "✂️", "sort": 9,  "project_type": "live-action"},
    {"id": "music",         "name": "音乐音效",  "code": "后期", "color": "#27272a", "phase": "postproduction", "icon": "🎵", "sort": 10, "project_type": "live-action"},
    {"id": "revision",      "name": "修改反馈",  "code": "后期", "color": "#18181b", "phase": "postproduction", "icon": "🔄", "sort": 11, "project_type": "live-action"},
    {"id": "acopy",         "name": "Acopy",    "code": "后期", "color": "#09090b", "phase": "postproduction", "icon": "🔍", "sort": 12, "project_type": "live-action"},
    {"id": "bcopy",         "name": "Bcopy",    "code": "后期", "color": "#09090b", "phase": "postproduction", "icon": "🔍", "sort": 13, "project_type": "live-action"},
    {"id": "delivery",      "name": "交付",     "code": "后期", "color": "#fbbf24", "phase": "postproduction", "icon": "📦", "sort": 14, "project_type": "live-action"},

    # =========================================================================
    # CG 动画（cg）
    # =========================================================================
    {"id": "cg-concept",    "name": "创意概念",  "code": "创意", "color": "#a78bfa", "phase": "creative",       "icon": "💡", "sort": 1,  "project_type": "cg"},
    {"id": "cg-script",     "name": "剧本/文案", "code": "创意", "color": "#8b5cf6", "phase": "creative",       "icon": "📝", "sort": 2,  "project_type": "cg"},
    {"id": "cg-storyboard", "name": "故事板",    "code": "前期", "color": "#7c3aed", "phase": "preproduction",  "icon": "🎨", "sort": 3,  "project_type": "cg"},
    {"id": "cg-reference",  "name": "参考收集",  "code": "前期", "color": "#6d28d9", "phase": "preproduction",  "icon": "📚", "sort": 4,  "project_type": "cg"},
    {"id": "cg-modeling",   "name": "资产建模",  "code": "制作", "color": "#8b5cf6", "phase": "production",     "icon": "🏗️", "sort": 5,  "project_type": "cg"},
    {"id": "cg-texture",    "name": "材质贴图",  "code": "制作", "color": "#a78bfa", "phase": "production",     "icon": "🎨", "sort": 6,  "project_type": "cg"},
    {"id": "cg-rigging",    "name": "绑定/变形", "code": "制作", "color": "#7c3aed", "phase": "production",     "icon": "🎭", "sort": 7,  "project_type": "cg"},
    {"id": "cg-animation",  "name": "动画制作",  "code": "制作", "color": "#6d28d9", "phase": "production",     "icon": "🎬", "sort": 8,  "project_type": "cg"},
    {"id": "cg-lighting",   "name": "灯光渲染",  "code": "制作", "color": "#6366f1", "phase": "production",     "icon": "💡", "sort": 9,  "project_type": "cg"},
    {"id": "cg-composite",  "name": "合成输出",  "code": "后期", "color": "#4f46e5", "phase": "postproduction", "icon": "✨", "sort": 10, "project_type": "cg"},
    {"id": "cg-audio",      "name": "音效/配乐", "code": "后期", "color": "#818cf8", "phase": "postproduction", "icon": "🎵", "sort": 11, "project_type": "cg"},
    {"id": "cg-review",     "name": "审阅修改",  "code": "后期", "color": "#6366f1", "phase": "postproduction", "icon": "🔄", "sort": 12, "project_type": "cg"},
    {"id": "cg-final",      "name": "终审交付",  "code": "后期", "color": "#4f46e5", "phase": "postproduction", "icon": "📦", "sort": 13, "project_type": "cg"},
]
