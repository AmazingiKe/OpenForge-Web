import os
from dotenv import load_dotenv
from pathlib import Path

# 加载根目录的 .env 文件
root = Path(__file__).parents[2]
env_path = root / ".env"

# 加载 .env 环境变量文件
load_dotenv(dotenv_path=env_path.as_posix())


# env 空路径有问题
def get_env(key: str, default: str = None) -> str:
    val = os.getenv(key)
    if val is None or val == "":
        return default
    return val


def get_env_required(key: str, hint: str = "") -> str:
    # 关键配置缺失即快速失败: 杜绝魔法值默认导致换机静默写错路径
    # hint 给运维明确指引 (该填什么 / 为什么需要)
    val = os.getenv(key)
    if val is not None and val != "":
        return val
    if hint:
        message = f"缺失必需环境变量 {key}: {hint}"
    else:
        message = f"缺失必需环境变量 {key}"
    raise RuntimeError(message)


def get_csv_env(key: str, default: str) -> list[str]:
    raw_value = get_env(key, default)
    origins: list[str] = []
    for item in raw_value.split(","):
        origin = item.strip()
        if origin:
            origins.append(origin)
    return origins


class Config:
    """系统全局配置类"""

    # ========== 数据库配置 ==========
    # 数据库连接字符串
    DATABASE_URL = os.getenv("DATABASE_URL")

    # Redis 连接字符串 (预留用于缓存/消息队列)
    REDIS_URL = os.getenv("REDIS_URL")

    # Kidoo 旧库只读连接 (ktrk_kidoo，禁止写操作)
    KIDOO_DATABASE_URL = os.getenv("KIDOO_DATABASE_URL")

    # 是否启用数据库功能
    ENABLE_DB = os.getenv("ENABLE_DB") == "1"

    # 是否在启动时初始化数据库
    ENABLE_DB_INIT = os.getenv("ENABLE_DB_INIT") == "1"

    # ========== 日志配置 ==========
    # 日志目录（默认为 server/logs）
    LOG_DIR = get_env("LOG_DIR", None)

    # 日志级别 (DEBUG, INFO, WARNING, ERROR, CRITICAL)
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")

    # 是否启用文件日志
    ENABLE_FILE_LOGGING = os.getenv("ENABLE_FILE_LOGGING", "1") == "1"

    # 是否启用控制台日志
    ENABLE_CONSOLE_LOGGING = os.getenv("ENABLE_CONSOLE_LOGGING", "1") == "1"

    # 单个日志文件最大大小（MB）
    LOG_MAX_FILE_SIZE_MB = int(os.getenv("LOG_MAX_FILE_SIZE_MB", "10"))

    # 保留的日志文件数量
    LOG_BACKUP_COUNT = int(os.getenv("LOG_BACKUP_COUNT", "5"))

    # 是否启用按天轮转（而非按大小）
    ENABLE_DAILY_LOG_ROTATION = os.getenv("ENABLE_DAILY_LOG_ROTATION", "0") == "1"

    # ========== 企业微信配置 ==========
    # 企业微信企业ID
    WECHAT_CORP_ID = os.getenv("WECHAT_CORP_ID")

    # 企业微信应用Secret
    WECHAT_CORP_SECRET = os.getenv("WECHAT_CORP_SECRET")

    # 企业微信应用AgentID
    WECHAT_AGENT_ID = os.getenv("WECHAT_AGENT_ID")

    # 调休审批模板ID
    WECHAT_APPROVAL_TEMPLATE_ID = os.getenv("WECHAT_APPROVAL_TEMPLATE_ID")

    # Token刷新提前时间（秒）- 剩余有效期小于此值时自动刷新
    WECHAT_TOKEN_REFRESH_BEFORE = int(os.getenv("WECHAT_TOKEN_REFRESH_BEFORE", "300"))

    # 数据同步回溯天数
    WECHAT_SYNC_DAYS_BACK = int(os.getenv("WECHAT_SYNC_DAYS_BACK", "7"))

    # ========== 内网登录认证配置 ==========
    # JWT 密钥（生产环境必须设置强随机值）
    JWT_SECRET_KEY = get_env_required("JWT_SECRET_KEY", "请生成并配置至少 32 字节的随机密钥")
    JWT_ALGORITHM = get_env("JWT_ALGORITHM", "HS256")
    # JWT 过期时间（小时）
    JWT_EXPIRE_HOURS = int(get_env("JWT_EXPIRE_HOURS", "8"))
    # Cookie 会话的跨域请求仅允许明确列出的前端来源，禁止通配符。
    CORS_ORIGINS = get_csv_env("CORS_ORIGINS", "http://localhost:5173")
    # 固定 Token 白名单（可选，逗号分隔，空则不校验）
    FORGE_API_KEYS = [
        k.strip() for k in get_env("FORGE_API_KEYS", "").split(",") if k.strip()
    ]

    # ========== 认证 v2 配置（详见 docs/backend/auth/specs/认证授权重设计_v2.md）==========
    # bcrypt cost 因子（10 ≈ 60ms，Web 体感优先；DCC 二登走指纹不验密）
    BCRYPT_COST = int(get_env("BCRYPT_COST", "10"))
    # 会话有效期（天），滑动窗口：每次有效请求 expires_at = now + N天
    SESSION_TTL_DAYS = int(get_env("SESSION_TTL_DAYS", "30"))
    # 登录失败限流：连续 N 次锁定 M 分钟
    LOGIN_MAX_ATTEMPTS = int(get_env("LOGIN_MAX_ATTEMPTS", "10"))
    LOGIN_LOCK_MINUTES = int(get_env("LOGIN_LOCK_MINUTES", "15"))
    # 长期休眠自动归档天数（login lazy 触发，无 cron）
    INACTIVITY_DAYS = int(get_env("INACTIVITY_DAYS", "90"))
    # DCC 设备数上限（管理员可调）
    DCC_DEVICE_LIMIT = int(get_env("DCC_DEVICE_LIMIT", "5"))
    # Cookie 名（前端读取）
    SESSION_COOKIE_NAME = get_env("SESSION_COOKIE_NAME", "forge_session")
    # Cookie Secure 标志（HTTPS 生产环境必须 true；内网开发可 false）
    SESSION_COOKIE_SECURE = get_env("SESSION_COOKIE_SECURE", "0") == "1"
    # 首次设密一次性 token TTL (小时), bootstrap 流程用
    SETUP_TOKEN_TTL_HOURS = int(get_env("SETUP_TOKEN_TTL_HOURS", "24"))

    # ========== 用户上传资源配置 ==========
    # 上传数据物理根 (写端): FastAPI 落盘目标, 宿主走 TrueNAS SMB 盘符
    # 通用路径契约: 容器内统一 /srv/uploads, URL 统一 /uploads; 本变量只决定宿主物理后端
    # 无默认值: 缺失即 fail-fast, 防止换机时静默写错盘 (禁止魔法值默认)
    UPLOAD_ROOT = Path(get_env_required("UPLOAD_HOST_DIR", "宿主上传数据根, 例 F:/ (SMB 挂载点)"))
    # URL 前缀, 必须和 nginx alias / FastAPI StaticFiles mount 对齐
    UPLOAD_URL_PREFIX = get_env("UPLOAD_URL_PREFIX", "/uploads")
    # 是否由 FastAPI 直接挂载 StaticFiles 服务上传文件
    # 开发态 1 (无 nginx), 生产态 0 (走 nginx alias 直读, 性能更优)
    SERVE_UPLOADS_BY_FASTAPI = get_env("SERVE_UPLOADS_BY_FASTAPI", "1") == "1"

    # 头像上传约束
    AVATAR_MAX_BYTES = int(get_env("AVATAR_MAX_BYTES", str(5 * 1024 * 1024)))   # 5 MB
    AVATAR_OUTPUT_SIZE = int(get_env("AVATAR_OUTPUT_SIZE", "256"))              # 输出方图边长 (px)
    AVATAR_OUTPUT_QUALITY = int(get_env("AVATAR_OUTPUT_QUALITY", "85"))         # webp 编码质量
    AVATAR_ALLOWED_MIME = tuple(
        m.strip() for m in get_env(
            "AVATAR_ALLOWED_MIME", "image/jpeg,image/png,image/webp,image/gif"
        ).split(",") if m.strip()
    )


# 导出配置实例
config = Config()
