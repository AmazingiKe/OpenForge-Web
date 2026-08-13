# 企业微信模块 - 常量定义

# 企业微信API基础URL
WECHAT_API_BASE_URL = "https://qyapi.weixin.qq.com/cgi-bin"

# API端点
ENDPOINT_GET_TOKEN = "gettoken"
ENDPOINT_GET_APPROVAL_DATA = "oa/getapprovaldata"
ENDPOINT_GET_APPROVAL_DETAIL = "oa/getapprovaldetail"
ENDPOINT_GET_USER = "user/get"
ENDPOINT_LIST_DEPARTMENT_USERS = "user/simplelist"

# Token相关错误码
ERRCODE_SUCCESS = 0
ERRCODE_TOKEN_INVALID = 40014      # 不合法的access_token
ERRCODE_TOKEN_EXPIRED = 42001      # access_token已过期
ERRCODE_RATE_LIMIT = 45009         # 接口调用超过限制

# 速率限制（企业微信官方限制）
RATE_LIMIT_PER_SECOND = 20         # 每秒最多20次请求
RATE_LIMIT_PER_MINUTE = 1500       # 每分钟最多1500次请求

# 默认配置
DEFAULT_TOKEN_EXPIRES_IN = 7200    # Token默认有效期（秒）
DEFAULT_REFRESH_BEFORE = 300       # 提前刷新时间（秒）
DEFAULT_SYNC_DAYS_BACK = 7         # 默认同步回溯天数
DEFAULT_PAGE_SIZE = 100            # 默认分页大小

# 审批类型映射
APPROVAL_TYPE_MAPPING = {
    "年假": "ANNUAL_LEAVE",
    "病假": "SICK_LEAVE",
    "事假": "PERSONAL_LEAVE",
    "调休": "COMPENSATORY",
}
