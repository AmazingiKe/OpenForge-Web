import random
import uuid
from fastapi import Body, Depends

from forge_server.modules.auth.guard import guarded_router

# v4 开放模式: 登录即可, 不挂权限码 (v3 决策: ASSET 权限码已硬删)
router = guarded_router()

# ForgeAsset demo 模拟资产库（子集，覆盖所有 5 种类型）
_MOCK_ASSETS: list[dict] = [
    {
        "name": "古朴哥特式城堡石板路",
        "type": "Surface",
        "category": "Medieval",
        "sizeCode": "Large",
        "state": "Weathered",
        "environment": "Forest",
        "colors": ["Dark", "Neutral"],
        "tags": ["stone", "castle", "gothic", "floor", "medieval"],
        "description": "来自 11 世纪城堡前厅的暗黑色裂缝破损石板铺装，附有苔藓侵蚀痕迹。",
        "publishedDate": "AI GEN",
        "resolution": "4K",
        "trisCount": "Seamless Surface",
        "formats": ["PNG", "EXR"],
        "imageUrl": "linear-gradient(135deg, #1a1c20 0%, #2a2d33 50%, #1a1c20 100%)",
        "textureMaps": {"albedo": "#202225", "roughness": "#dfdfdf", "normal": "#4338ca", "displacement": "#27272a", "ao": "#09090b"},
        "isDownloaded": False,
        "isExported": False,
        "downloadProgress": 0,
    },
    {
        "name": "赛博朋克锈迹铸铁底板",
        "type": "Surface",
        "category": "Industrial",
        "sizeCode": "Medium",
        "state": "Rusted",
        "environment": "Urban",
        "colors": ["Dark", "Cool"],
        "tags": ["metal", "cyberpunk", "rust", "industrial", "glow"],
        "description": "加固的工业暗黑铸铁底板，附带微弱发光铜线排线，赛博朋克风格。",
        "publishedDate": "AI GEN",
        "resolution": "4K",
        "trisCount": "Seamless Surface",
        "formats": ["PNG", "EXR"],
        "imageUrl": "linear-gradient(135deg, #0f1118 0%, #1a2030 50%, #0f1118 100%)",
        "textureMaps": {"albedo": "#1a1b1d", "roughness": "#3f3f46", "normal": "#4b5563", "displacement": "#000000", "ao": "#09090b"},
        "isDownloaded": False,
        "isExported": False,
        "downloadProgress": 0,
    },
    {
        "name": "异星发光孢子灌木",
        "type": "3D Asset",
        "category": "Sci-Fi",
        "sizeCode": "Medium",
        "state": "Pristine",
        "environment": "Sci-Fi",
        "colors": ["Cool", "Bright"],
        "tags": ["plant", "alien", "glow", "sci-fi", "bioluminescent"],
        "description": "长有散发蓝绿色发光孢子的奇异科幻系地表植被模型，适合外星环境场景。",
        "publishedDate": "AI GEN",
        "resolution": "4K",
        "trisCount": "3,840 tris",
        "formats": ["FBX", "USD"],
        "imageUrl": "linear-gradient(135deg, #0a1a0f 0%, #0d2b1f 50%, #061510 100%)",
        "textureMaps": {"albedo": "#0d4a2f", "roughness": "#22c55e", "normal": "#38bdf8", "displacement": "#052e16", "ao": "#022c22"},
        "isDownloaded": False,
        "isExported": False,
        "downloadProgress": 0,
    },
    {
        "name": "街区公路警示标线贴花",
        "type": "Decal",
        "category": "Urban",
        "sizeCode": "Small",
        "state": "Weathered",
        "environment": "Urban",
        "colors": ["Warm", "Neutral"],
        "tags": ["road", "marking", "yellow", "warning", "urban", "decal"],
        "description": "喷涂在粗糙路面表面、带有斑驳裂纹的黄色公路警示标线贴纸。",
        "publishedDate": "AI GEN",
        "resolution": "2K",
        "trisCount": "Single Quad Decal",
        "formats": ["PNG", "TGA"],
        "imageUrl": "linear-gradient(135deg, #1a1500 0%, #2a2200 50%, #1a1500 100%)",
        "textureMaps": {"albedo": "#ca8a04", "roughness": "#d4d4d8", "normal": "#818cf8", "displacement": "#000000", "ao": "#292524"},
        "isDownloaded": False,
        "isExported": False,
        "downloadProgress": 0,
    },
    {
        "name": "沙漠多边形图集组",
        "type": "Atlas",
        "category": "Desert",
        "sizeCode": "Large",
        "state": "Weathered",
        "environment": "Desert",
        "colors": ["Warm", "Neutral"],
        "tags": ["desert", "sand", "rock", "atlas", "tileable"],
        "description": "荒漠戈壁多功能组合图集，包含沙丘、岩石、碎石等多种地表变体。",
        "publishedDate": "AI GEN",
        "resolution": "8K",
        "trisCount": "Atlas Sheet",
        "formats": ["PNG", "EXR", "TIFF"],
        "imageUrl": "linear-gradient(135deg, #3d2b0f 0%, #5a3e1a 50%, #3d2b0f 100%)",
        "textureMaps": {"albedo": "#c2a06a", "roughness": "#d6c9b0", "normal": "#a5b4fc", "displacement": "#6b4f2a", "ao": "#4a3820"},
        "isDownloaded": False,
        "isExported": False,
        "downloadProgress": 0,
    },
]


@router.post("/generate")
async def generate_asset(payload: dict = Body(...)) -> dict:
    """ForgeAsset demo mock —— 根据请求 type 随机返回模板资产（不调用真实 AI）"""
    asset_type = payload.get("type", "Surface")
    candidates = [a for a in _MOCK_ASSETS if a["type"] == asset_type]
    base = random.choice(candidates if candidates else _MOCK_ASSETS)
    return {**base, "id": f"ai-{uuid.uuid4().hex[:8]}"}
