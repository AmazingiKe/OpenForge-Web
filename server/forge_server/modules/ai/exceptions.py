class AIServiceError(Exception):
    """AI 服务异常，支持友好的错误消息和错误码"""

    def __init__(self, message: str, code: str = "UNKNOWN", retryable: bool = False):
        self.message = message
        self.code = code
        self.retryable = retryable
        super().__init__(message)
