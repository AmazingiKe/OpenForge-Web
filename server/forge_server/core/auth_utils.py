# Forge Core - 认证工具
# 密码哈希与校验；cost 来自 config 统一管理（v2 默认 10）
#
# 注意：passlib 1.7 与新版 bcrypt 4.x 存在兼容性问题（其内部 detect_wrap_bug 测试用例
# 超过 72 字节会抛 ValueError），故直接使用 bcrypt 库，避免引入新依赖

import bcrypt

from forge_server.core.config import config


def hash_password(password: str) -> str:
    """将明文密码转为 bcrypt 哈希字符串"""
    # bcrypt 仅支持前 72 字节，超长部分忽略（与业界一致行为）
    pw_bytes = password.encode("utf-8")[:72]
    salt = bcrypt.gensalt(rounds=config.BCRYPT_COST)
    return bcrypt.hashpw(pw_bytes, salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """校验明文密码与哈希是否匹配；任意异常视为校验失败"""
    if not hashed_password:
        return False
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8")[:72],
            hashed_password.encode("utf-8"),
        )
    except (ValueError, TypeError):
        return False
