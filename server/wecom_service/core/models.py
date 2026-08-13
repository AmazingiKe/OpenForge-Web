from typing import Optional, List, Dict, Any
from datetime import datetime
from sqlmodel import SQLModel, Field, Column, Enum as SQLEnum
from sqlalchemy import func, String, UniqueConstraint, Index
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from pydantic import validator
import enum

from forge_core.log_db import LogDBModel

class TokenStatus(str, enum.Enum):
    """Token状态枚举"""
    ACTIVE = "ACTIVE"           # 活跃可用
    EXPIRING = "EXPIRING"       # 即将过期
    EXPIRED = "EXPIRED"         # 已过期
    REFRESHING = "REFRESHING"   # 刷新中
    FAILED = "FAILED"           # 刷新失败

class SecretKey(str, enum.Enum):
    """
    系统密钥注册表 (Token 类型标识)
    """
    WECHAT_AGENT_SECRET = "wechat_agent_secret"           # 企业微信应用Secret
    WECHAT_ADDRESS_BOOK_SECRET = "wechat_address_book_secret" # 通讯录Secret

class WeComToken(SQLModel, table=True):
    """企业微信Access Token管理表"""
    __tablename__ = "wecom_tokens"

    id: str = Field(primary_key=True, index=True)
    access_token: str = Field(nullable=False)

    # 状态
    status: TokenStatus = Field(
        sa_column=Column(SQLEnum(TokenStatus, native_enum=False), nullable=False),
        default=TokenStatus.ACTIVE.value
    )

    # 时间戳
    expires_at: datetime = Field(nullable=False)      # 过期时间
    refreshed_at: Optional[datetime] = Field(nullable=True)  # 上次刷新时间

    # 统计字段
    refresh_count: int = Field(default=0)             # 刷新次数
    error_count: int = Field(default=0)               # 错误次数
    last_error: Optional[str] = Field(nullable=True)  # 最后错误信息

    # 元数据
    corp_id: str = Field(nullable=False, index=True)  # 企业ID
    secret_type: SecretKey = Field(default=SecretKey.WECHAT_AGENT_SECRET, nullable=False) # Secret类型 (使用Enum)
    is_active: bool = Field(default=True)
    
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class WeComDepartment(SQLModel, table=True):
    """企业微信部门原始数据表"""
    __tablename__ = "wecom_department"

    id: int = Field(primary_key=True)
    name: str = Field(nullable=False, max_length=128)
    # 根节点在外部平台可能为 0，写入前应清洗为 None。
    parentid: Optional[int] = Field(default=None, foreign_key="wecom_department.id")
    order: int = Field(default=0)
    department_leader: List[str] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default="[]")
    )
    data_hash: str = Field(default="", max_length=64)
    last_synced_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )

    def __init__(self, **data):
        if data.get("parentid") in (0, "0", ""):
            data["parentid"] = None
        super().__init__(**data)

    @validator("parentid", pre=True)
    def normalize_root_parentid(cls, value):
        """企业微信根部门可能传 0，统一转成 NULL 以满足自引用外键。"""
        if value in (0, "0", ""):
            return None
        return value


class WeComUser(SQLModel, table=True):
    """企业微信成员原始数据表"""
    __tablename__ = "wecom_user"

    id: Optional[int] = Field(default=None, primary_key=True)
    userid: str = Field(nullable=False, max_length=64, index=True, unique=True)
    name: str = Field(nullable=False, max_length=128, index=True)
    department: List[int] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default="[]")
    )
    position: Optional[str] = Field(default="", max_length=128)
    status: int = Field(default=1)
    isleader: int = Field(default=0)
    extattr: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default="{}")
    )
    english_name: Optional[str] = Field(default="", max_length=128)
    email: Optional[str] = Field(default="", max_length=256)
    mobile: Optional[str] = Field(default="", max_length=32)
    telephone: Optional[str] = Field(default="", max_length=32)
    enable: int = Field(default=1)
    hide_mobile: int = Field(default=0)
    order: List[int] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default="[]")
    )
    external_profile: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default="{}")
    )
    main_department: Optional[int] = Field(default=None)
    alias: Optional[str] = Field(default="", max_length=128)
    is_leader_in_dept: List[int] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default="[]")
    )
    direct_leader: List[str] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default="[]")
    )
    data_hash: str = Field(default="", max_length=64)
    last_synced_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class WeComUserLink(SQLModel, table=True):
    """企业微信用户与Forge用户关联表"""
    __tablename__ = "wecom_user_links"
    __table_args__ = (
        UniqueConstraint(
            "wecom_user_id", "user_id",
            name="uq_wecom_user_links_wecom_user"
        ),
        Index("idx_wecom_user_links_wecom_user_id", "wecom_user_id"),
        Index("idx_wecom_user_links_user_id", "user_id"),
    )

    id: str = Field(
        sa_column=Column(String(64), primary_key=True, nullable=False)
    )
    wecom_user_id: str = Field(
        sa_column=Column(String(64), nullable=False, index=True)
    )
    user_id: str = Field(
        sa_column=Column(String(64), nullable=False, index=True)
    )
    is_active: bool = Field(default=True)
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class WeComVacationBalance(SQLModel, table=True):
    """
    [职责] 存储企业微信 OA 假期余额快照，upsert 覆盖写
    [场景] 报表展示、审批前余额校验
    [可替换性] 若需历史版本，加 id 字段改为追加写
    """
    __tablename__ = "wecom_vacation_balances"

    # 复合主键：(wecom_userid, vacation_type_id) 天然唯一，upsert 直接 ON CONFLICT 覆盖
    wecom_userid: str = Field(
        primary_key=True,
        max_length=64,
    )
    vacation_type_id: int = Field(
        primary_key=True,
        description="企业微信假期类型 ID（与微信 quota[].id 对应）",
    )

    vacation_name: str = Field(max_length=64)               # 冗余存假期名，避免关联查询
    assign_duration: int = Field(default=0)                  # 企业分配时长（秒）
    real_assign_duration: int = Field(default=0)             # 实际分配时长（秒，含调整）
    used_duration: int = Field(default=0)                    # 已使用时长（秒）
    left_duration: int = Field(default=0)                    # 剩余时长（秒）

    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()},
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()},
    )


class WeComApprovalDetail(SQLModel, table=True):
    """
    [职责] 存储企业微信审批详情快照，upsert 覆盖写
    [场景] 审批查询、报表统计、审计追溯、时间线展示
    [可替换性] 若需历史版本，改为追加写，加 id 字段和 apply_time 微秒级排序
    """
    __tablename__ = "wecom_approval_detail"
    __table_args__ = (
        Index("idx_wecom_approval_detail_userid", "userid"),
        Index("idx_wecom_approval_detail_sp_type", "sp_type"),
        Index("idx_wecom_approval_detail_apply_time", "apply_time"),
        Index("idx_wecom_approval_detail_userid_sp_type_apply_time", "userid", "sp_type", "apply_time"),
    )

    # 主键：审批单号，天然唯一
    sp_no: str = Field(
        primary_key=True,
        max_length=128,
    )

    # 业务字段：冗余存储避免关联查询
    userid: str = Field(nullable=False, max_length=64, index=True)
    sp_type: int = Field(nullable=False, index=True, description="审批类型编号（从sp_name前缀提取）")
    sp_name: str = Field(nullable=False, max_length=128, description="审批类型全名（如'1、请假'）")
    template_id: str = Field(nullable=False, max_length=64)
    sp_status: int = Field(nullable=False, description="审批状态：1审批中/2通过/3驳回/4撤销")
    apply_time: Optional[datetime] = Field(default=None, index=True, description="申请时间")

    # 从 raw_info 解析出的实际时间范围（请假/出差等有效时段）
    # sp_type=1 请假：从 Vacation 控件解析；其他类型暂为 None
    start_time: Optional[datetime] = Field(
        default=None,
        sa_column=Column("start_time", sa.DateTime(timezone=False), nullable=True, index=True),
        description="审批生效开始时间（从 raw_info 解析）"
    )
    end_time: Optional[datetime] = Field(
        default=None,
        sa_column=Column("end_time", sa.DateTime(timezone=False), nullable=True),
        description="审批生效结束时间（从 raw_info 解析）"
    )

    # 原始数据：JSONB，保留供 Phase 2 深度解析
    raw_info: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default="{}")
    )

    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()},
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()},
    )


class WeComSyncTaskLog(LogDBModel, table=True):
    """企业微信同步任务审计表（写入日志库 forge_pipeline_log）"""
    __tablename__ = "wecom_sync_task_log"

    task_id: str = Field(primary_key=True, max_length=64)
    start_time: datetime = Field(nullable=False)
    end_time: Optional[datetime] = Field(default=None)
    total: int = Field(default=0)
    success: int = Field(default=0)
    failed: int = Field(default=0)
    api_str: str = Field(default="", max_length=255, index=True)
    task_type: str = Field(default="manual", max_length=64, index=True)
    sync_scope: Optional[str] = Field(default=None, max_length=255)
    truncated: bool = Field(default=False)
    error_summary: Optional[str] = Field(default=None, max_length=255)
    error_detail: Optional[str] = Field(default=None)
    retry_count: int = Field(default=0)
    # 近一次调用的请求/响应元数据，便于审计与排查
    request_url: Optional[str] = Field(default=None, max_length=512)
    request_params: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default="{}")
    )
    request_body: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default="{}")
    )
    response_body: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default="{}")
    )
    response_headers: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default="{}")
    )
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )


class WeComSyncTaskItem(LogDBModel, table=True):
    """
    企业微信同步任务明细表（写入日志库 forge_pipeline_log）

    职责: 记录每一条审批/用户/部门的处理结果，按 task_id 挂载到主任务
    场景: 排查单条失败（按 item_id 直接查）、统计失败 Top N、重试
    可替换性: payload 用 JSONB 承载个性化上下文，列结构稳定
    """
    __tablename__ = "wecom_sync_task_item"

    id: Optional[int] = Field(default=None, primary_key=True)
    # 主任务外键；主任务被删时级联清理明细
    task_id: str = Field(
        sa_column=Column(
            sa.String(64),
            sa.ForeignKey("wecom_sync_task_log.task_id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        )
    )
    # 业务 ID：sp_no / userid / dept_id / vacation_id 等
    item_id: str = Field(index=True, max_length=128)
    # success / failed / skipped
    status: str = Field(index=True, max_length=16)
    # 单条耗时（毫秒），可选
    duration_ms: Optional[float] = Field(default=None)
    # 失败原因
    error: Optional[str] = Field(default=None)
    # 单条原始数据 / 额外上下文
    payload: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default="{}"),
    )
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()},
    )
