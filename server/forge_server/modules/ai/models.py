# Forge AI Module - Data Models
# 流水分析结果表（仅存储总资金分析）、状态面板 AI 建议结果表

import uuid
from datetime import date, datetime
from enum import Enum
from typing import Any, Dict, List, Optional

from sqlalchemy import ARRAY, Column, Date, Enum as SQLEnum, JSON, String, Text, func
from sqlmodel import Field, SQLModel


def _generate_uuid() -> str:
    return str(uuid.uuid4())


class ProtocolType(str, Enum):
    """AI Provider 协议类型"""

    OPENAI = "OpenAI"
    OPENAI_COMPATIBLE = "OpenAI-Compatible"
    ANTHROPIC = "Anthropic"
    ANTHROPIC_MESSAGES = "Anthropic Messages (Native)"
    AMAZON_BEDROCK = "Amazon-Bedrock"
    GOOGLE = "Google"


class FlowAnalysisResult(SQLModel, table=True):
    """总资金流水 AI 分析结果表，按 date_range 存入，便于回溯"""

    __tablename__ = "ai_flow_analysis_results"

    id: str = Field(primary_key=True, index=True, default_factory=_generate_uuid)
    date_range_start: date = Field(sa_column=Column(Date, nullable=False))
    date_range_end: date = Field(sa_column=Column(Date, nullable=False))
    scope: str = Field(default="total", nullable=False)  # 固定 "total"，仅总资金
    provider: str = Field(nullable=False)
    model: str = Field(nullable=False)
    content: str = Field(sa_column=Column(Text, nullable=False))
    usage: Optional[Dict[str, Any]] = Field(
        default=None, sa_column=Column(JSON, nullable=True)
    )
    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )


class StatusAdviceResult(SQLModel, table=True):
    """状态面板 AI 建议结果表，按 user_id + week_start 存入，每 12 小时定时刷新"""

    __tablename__ = "ai_flow_status_advice_results"

    id: str = Field(primary_key=True, index=True, default_factory=_generate_uuid)
    user_id: str = Field(sa_column=Column(String, nullable=False, index=True))
    week_start: date = Field(sa_column=Column(Date, nullable=False))
    provider: str = Field(nullable=False)
    model: str = Field(nullable=False)
    content: str = Field(sa_column=Column(Text, nullable=False))
    tone: str = Field(
        default="positive", nullable=False
    )  # positive | neutral | warning
    usage: Optional[Dict[str, Any]] = Field(
        default=None, sa_column=Column(JSON, nullable=True)
    )
    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )


class AIConversation(SQLModel, table=True):
    """AI 助手会话表 - 浮窗对话整包快照持久化（UI turns + AG-UI 消息双份，恢复即续聊）"""

    __tablename__ = "ai_conversations"

    id: str = Field(primary_key=True, index=True, default_factory=_generate_uuid)
    user_id: str = Field(sa_column=Column(String, nullable=False, index=True))  # 会话归属人
    project_id: Optional[str] = Field(default=None, nullable=True)  # 关联项目（可空）
    title: str = Field(nullable=False)  # 首条用户消息截断生成
    # {"turns": [...], "agent_messages": [...]}：turns 供 UI 重现，agent_messages 供模型续聊上下文
    messages: Dict[str, Any] = Field(
        default_factory=dict, sa_column=Column(JSON, nullable=False)
    )
    is_active: bool = Field(default=True)  # 软删除
    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()},
    )


# 单例表主键常量，全局仅一行
AISYSTEM_CONFIG_ID = "default"


class AISystemConfig(SQLModel, table=True):
    """AI 全局配置表（单例）：默认系统提示词、全局代理、请求超时等。"""

    __tablename__ = "ai_system_config"

    id: str = Field(primary_key=True, default=AISYSTEM_CONFIG_ID)
    default_system_prompt: str = Field(
        default="You are a data analysis assistant. Provide concise, structured insights.",
        sa_column=Column(Text, nullable=False),
    )
    global_proxy_url: Optional[str] = Field(
        default=None, sa_column=Column(String(500), nullable=True)
    )
    request_timeout_s: int = Field(default=60, nullable=False)


class AIProviderConfig(SQLModel, table=True):
    """AI Provider 配置表：用于统一管理多种能力（LLM/TTS/图像等）的模型接入配置。"""

    __tablename__ = "ai_provider_config"

    id: str = Field(primary_key=True, index=True, default_factory=_generate_uuid)
    # 唯一标识，用于调用时指定 provider（如 openai、minimax-chat）
    name: str = Field(
        sa_column=Column(String(100), nullable=False, unique=True, index=True)
    )
    # 归类码：同一厂商/产品线下的多条配置可共用一个 code（如 minimax）
    code: Optional[str] = Field(
        default=None, sa_column=Column(String(100), nullable=True, index=True)
    )
    # 备注：用于记录该配置用途/限制/说明
    note: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    # 标签：能力维度（如 llm,multimodal,tts,image-gen），支持多选
    tag: Optional[List[str]] = Field(
        default=None, sa_column=Column(ARRAY(String), nullable=True)
    )
    # AI Provider 协议类型
    protocol: ProtocolType = Field(
        sa_column=Column(SQLEnum(ProtocolType, native_enum=False), nullable=False)
    )
    # 自定义 API Endpoint，空则走协议默认
    api_base: Optional[str] = Field(
        default=None, sa_column=Column(String(500), nullable=True)
    )
    api_key: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    default_model: str = Field(sa_column=Column(String(200), nullable=False))
    is_default: bool = Field(default=False, nullable=False)
    is_active: bool = Field(default=True, nullable=False)
    sort_order: int = Field(default=0, nullable=False)
    created_at: Optional[datetime] = Field(
        default=None, sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()},
    )
