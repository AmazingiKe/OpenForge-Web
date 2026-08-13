# Forge AI Module - Schemas
# Pydantic models for AI analysis requests

from enum import Enum
from pydantic import BaseModel, Field
from typing import Any, Dict, List, Literal, Optional

from forge_server.modules.ai.models import ProtocolType


class AITaskType(str, Enum):
    """AI 任务类型"""
    FLOW_ANALYSIS = "flow_analysis"       # 流水分析
    CRISIS_ANALYSIS = "crisis_analysis"   # 项目危机程度
    STATUS_ADVICE = "status_advice"      # 状态面板 AI 建议
    CUSTOM = "custom"                     # 通用分析


class AITaskRequest(BaseModel):
    """任务请求：指定 task_type + 可选 context"""
    task_type: AITaskType
    provider: Optional[str] = Field(
        None,
        max_length=100,
        description="Provider 配置名称（来自 AIProviderConfig.name）"
    )
    model: Optional[str] = Field(
        None,
        max_length=200,
        description="覆盖 provider 默认模型"
    )
    context: Optional[Dict[str, Any]] = Field(
        None,
        description="任务上下文（如 project_id, date_range 等）"
    )
    extra_prompt: Optional[str] = Field(
        None,
        description="额外补充提示"
    )


class AIAnalysisRequest(BaseModel):
    """AI 分析请求"""
    provider: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Provider 配置名称（来自 AIProviderConfig.name）"
    )
    model: Optional[str] = Field(
        None,
        max_length=200,
        description="覆盖 provider 默认模型"
    )
    prompt: str = Field(
        ...,
        description="用户提示词"
    )
    system_prompt: Optional[str] = Field(
        None,
        description="系统提示词"
    )
    data: Optional[Any] = Field(
        None,
        description="分析数据（对象、列表或字符串）"
    )
    temperature: Optional[float] = Field(
        0.7,
        ge=0.0,
        le=2.0,
        description="采样温度（0.0-2.0）"
    )
    top_p: Optional[float] = Field(
        None,
        ge=0.0,
        le=1.0,
        description="核采样参数"
    )
    max_tokens: Optional[int] = Field(
        None,
        gt=0,
        description="最大输出 token 数"
    )


class AIChatMessage(BaseModel):
    """多轮对话单条消息"""
    role: Literal["system", "user", "assistant"]
    content: str = Field(..., description="消息正文")


class AIChatRequest(BaseModel):
    """多轮对话请求（POST /ai/chat）：messages 原样透传，不做单轮拼装"""
    messages: List[AIChatMessage] = Field(
        ...,
        min_length=1,
        description="完整对话历史（含 system），按时间顺序"
    )
    provider: Optional[str] = Field(
        None,
        max_length=100,
        description="Provider 配置名称（来自 AIProviderConfig.name），缺省用全局默认"
    )
    model: Optional[str] = Field(
        None,
        max_length=200,
        description="覆盖 provider 默认模型"
    )
    temperature: Optional[float] = Field(
        0.7,
        ge=0.0,
        le=2.0,
        description="采样温度（0.0-2.0）"
    )


class AIChatResponse(BaseModel):
    """多轮对话响应"""
    provider: str
    model: str
    content: str
    usage: Optional[Dict[str, Any]] = None


class AIAnalysisResponse(BaseModel):
    provider: str
    model: str
    content: str
    usage: Optional[Dict[str, Any]] = None
    raw: Optional[Dict[str, Any]] = None
    content_structured: Optional[Dict[str, Any]] = Field(
        None,
        description="解析 content 为 JSON 后的五维结构化结果，供前端 5 张卡片展示",
    )


class FlowAnalysisResultItem(BaseModel):
    """单条流水分析结果（GET 返回或列表项）"""
    id: str
    date_range_start: str
    date_range_end: str
    scope: str
    provider: str
    model: str
    content: str
    usage: Optional[Dict[str, Any]] = None
    created_at: str
    content_structured: Optional[Dict[str, Any]] = None


class StatusAdviceResultItem(BaseModel):
    """单条状态面板 AI 建议结果（GET 返回）"""
    id: str
    user_id: str
    week_start: str
    provider: str
    model: str
    content: str
    tone: str  # positive | neutral | warning
    usage: Optional[Dict[str, Any]] = None
    created_at: str


class AIProviderConfigBase(BaseModel):
    """通用模型配置库基础字段。"""

    name: str = Field(..., min_length=1, max_length=100, description="provider 唯一标识")
    code: Optional[str] = Field(
        None,
        max_length=100,
        description="归类码（同厂商/产品线分组，例如 minimax）",
    )
    note: Optional[str] = Field(None, description="备注说明")
    tag: Optional[List[str]] = Field(
        None,
        description="能力标签数组，如 [llm, multimodal, tts, image-gen]",
    )
    protocol: ProtocolType = Field(..., description="AI Provider 协议类型")
    api_base: Optional[str] = Field(None, max_length=500, description="API Endpoint")
    api_key: Optional[str] = Field(None, description="API Key")
    default_model: str = Field(..., min_length=1, max_length=200, description="默认模型")
    is_default: bool = Field(False, description="是否全局默认")
    is_active: bool = Field(True, description="是否启用")
    sort_order: int = Field(0, description="排序")


class AIProviderConfigCreate(AIProviderConfigBase):
    """创建 provider 配置。"""

    pass


class AIProviderConfigUpdate(BaseModel):
    """更新 provider 配置（部分字段更新）。"""

    name: Optional[str] = Field(None, min_length=1, max_length=100)
    code: Optional[str] = Field(None, max_length=100)
    note: Optional[str] = None
    tag: Optional[List[str]] = None
    protocol: Optional[str] = Field(None, min_length=1, max_length=100)
    api_base: Optional[str] = Field(None, max_length=500)
    api_key: Optional[str] = None
    default_model: Optional[str] = Field(None, min_length=1, max_length=200)
    is_default: Optional[bool] = None
    is_active: Optional[bool] = None
    sort_order: Optional[int] = None


class AIProviderConfigResponse(BaseModel):
    """provider 配置响应（API Key 脱敏）。"""

    id: str
    name: str
    code: Optional[str] = None
    note: Optional[str] = None
    tag: Optional[List[str]] = None
    protocol: str
    api_base: Optional[str] = None
    api_key_masked: Optional[str] = None
    has_api_key: bool = False
    default_model: str
    is_default: bool
    is_active: bool
    sort_order: int
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class AIProviderTestRequest(BaseModel):
    """provider 测试请求，可按能力覆盖测试模式。"""

    test_tag: Optional[str] = Field(
        None,
        description="测试能力标签，默认取配置里的 tag（如 llm / tts / image-gen）。",
    )
    prompt: Optional[str] = Field(
        None,
        description="测试提示词（默认使用内置最小提示词）。",
    )


class AIProviderTestResponse(BaseModel):
    provider: str
    model: str
    success: bool
    message: str
    elapsed_ms: Optional[int] = None


# ---------- AI 全局配置（单例） ----------


class AISystemConfigResponse(BaseModel):
    """AI 全局配置响应（GET /ai/system-config）"""

    default_system_prompt: str
    global_proxy_url: Optional[str] = None
    request_timeout_s: int = 60


class AISystemConfigUpdate(BaseModel):
    """AI 全局配置更新（PUT /ai/system-config）"""

    default_system_prompt: Optional[str] = Field(None, description="默认系统提示词")
    global_proxy_url: Optional[str] = Field(None, max_length=500, description="全局代理 URL")
    request_timeout_s: Optional[int] = Field(None, ge=1, le=300, description="请求超时秒数")

# ---------- AI 助手会话持久化 ----------


class AIConversationCreate(BaseModel):
    """创建会话（POST /ai/conversations）"""

    title: str = Field(..., max_length=100, description="会话标题（首条用户消息截断）")
    project_id: Optional[str] = Field(None, description="关联项目 id（可空）")
    messages: Dict[str, Any] = Field(
        default_factory=dict, description="整包快照 {turns, agent_messages}"
    )


class AIConversationUpdate(BaseModel):
    """覆写会话快照（PUT /ai/conversations/{id}）"""

    title: Optional[str] = Field(None, max_length=100)
    messages: Optional[Dict[str, Any]] = None


class AIConversationSummary(BaseModel):
    """会话列表项（不带 messages，历史下拉用）"""

    id: str
    title: str
    project_id: Optional[str] = None
    updated_at: Optional[str] = None


class AIConversationDetail(AIConversationSummary):
    """会话完整快照（恢复续聊用）"""

    messages: Dict[str, Any] = Field(default_factory=dict)
