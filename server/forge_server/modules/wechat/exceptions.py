# 企业微信模块 - 自定义异常

class WeChatError(Exception):
    """企业微信模块基础异常"""
    pass


class TokenRefreshError(WeChatError):
    """Token刷新失败"""
    pass


class WeChatAPIError(WeChatError):
    """企业微信API错误"""
    def __init__(self, errcode: int, errmsg: str):
        self.errcode = errcode
        self.errmsg = errmsg
        super().__init__(f"[{errcode}] {errmsg}")


class RateLimitError(WeChatError):
    """频率限制错误"""
    pass


class SyncError(WeChatError):
    """数据同步错误"""
    pass
