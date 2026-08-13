# Search Module - Data Models
# 搜索索引数据模型

from sqlmodel import SQLModel, Field, ARRAY, String, Column
from sqlalchemy import Text, func, Index
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from datetime import datetime
from typing import Optional, List, Dict, Any


class SearchIndex(SQLModel, table=True):
    """搜索索引聚合根

    职责：
    - 存储各业务实体的搜索索引数据
    - 支持全文搜索（PostgreSQL tsvector）
    - 支持多维度过滤（JSONB结构化数据）
    - 支持权限过滤（permission_tags数组）

    设计理念：
    - entity_type + entity_id 关联到原始业务表
    - search_vector 存储分词后的全文索引
    - indexed_data 存储结构化字段（支持JSONB查询）
    - rank_weight 存储业务权重（用于排序）
    """
    __tablename__ = "search_indexes"

    # 核心标识
    id: str = Field(primary_key=True, index=True)
    entity_type: str = Field(nullable=False, index=True)  # "project", "work_unit", "user", "vendor"
    entity_id: str = Field(nullable=False, index=True)    # 关联到原始表的ID

    # 全文搜索字段
    search_vector: Optional[str] = Field(
        default=None,
        sa_column=Column("search_vector", TSVECTOR, nullable=True)
    )

    # 结构化索引数据（JSONB格式）
    indexed_data: Optional[Dict[str, Any]] = Field(
        default_factory=dict,
        sa_column=Column("indexed_data", JSONB, nullable=True)
    )
    # indexed_data 结构示例：
    # {
    #   "text_fields": {"name": "项目名称", "code": "PRJ001", "item_name": "SC01_010"},
    #   "numeric_fields": {"budget": 100000, "spent": 50000, "quantity": 150},
    #   "date_fields": {"start_date": "2024-01-15", "delivery_date": "2024-12-31"},
    #   "array_fields": {"pm_lead_ids": ["user1", "user2"], "categories": ["modeling", "animation"]},
    #   "tree_paths": {"department_path": "1.2.5", "category_path": "1.3"}
    # }

    # 业务权重与权限
    rank_weight: float = Field(default=1.0)               # 业务优先级权重 (1-10)
    permission_tags: Optional[List[str]] = Field(
        default_factory=list,
        sa_column=Column(ARRAY(String))
    )  # 权限标签，如 ["dept:tech", "project:PRJ001", "public"]

    # 元数据
    indexed_at: Optional[datetime] = Field(default=None)  # 索引构建时间
    version: int = Field(default=1)                       # 版本号（乐观锁）
    is_active: bool = Field(default=True)                 # 是否激活

    # 审计字段
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )

    # 索引定义
    __table_args__ = (
        # GIN索引：全文搜索核心
        Index("idx_search_vector_gin", "search_vector", postgresql_using="gin"),
        # GIN索引：JSONB查询优化
        Index("idx_indexed_data_gin", "indexed_data", postgresql_using="gin"),
        # 复合索引：按类型和权重排序
        Index("idx_entity_type_rank", "entity_type", "rank_weight"),
        # BTREE索引：按索引时间查询（用于增量更新）
        Index("idx_indexed_at", "indexed_at"),
        # 唯一约束：同一实体只能有一条索引记录
        Index("idx_entity_unique", "entity_type", "entity_id", unique=True),
    )


class SearchAuditLog(SQLModel, table=True):
    """搜索审计日志

    职责：
    - 记录所有搜索请求
    - 追踪查询性能
    - 分析用户搜索行为
    """
    __tablename__ = "search_audit_logs"

    id: str = Field(primary_key=True, index=True)

    # 查询信息
    query_text: Optional[str] = Field(default=None)       # 原始查询词
    entity_types: Optional[List[str]] = Field(
        default_factory=list,
        sa_column=Column(ARRAY(String))
    )  # 查询的实体类型
    filters_applied: Optional[Dict[str, Any]] = Field(
        default_factory=dict,
        sa_column=Column(JSONB)
    )  # 应用的过滤条件

    # 用户上下文
    user_id: Optional[str] = Field(default=None, index=True)
    department_id: Optional[str] = Field(default=None)
    business_scene: Optional[str] = Field(default=None)   # "work_assign", "budget_review"

    # 性能指标
    query_time_ms: Optional[int] = Field(default=None)    # 查询耗时（毫秒）
    total_hits: Optional[int] = Field(default=None)       # 命中总数
    results_returned: Optional[int] = Field(default=None) # 实际返回数量
    cache_hit: bool = Field(default=False)                # 是否命中缓存

    # 审计字段
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )

    __table_args__ = (
        Index("idx_user_created", "user_id", "created_at"),
        Index("idx_created_at", "created_at"),
    )


class SearchSynonym(SQLModel, table=True):
    """搜索同义词配置表（可选）

    职责：
    - 定义同义词映射关系
    - 支持查询扩展
    """
    __tablename__ = "search_synonyms"

    id: str = Field(primary_key=True, index=True)

    # 同义词组
    term: str = Field(nullable=False, index=True)         # 原始词
    synonyms: List[str] = Field(
        sa_column=Column(ARRAY(String))
    )  # 同义词列表

    # 配置
    language: str = Field(default="zh_CN")                # 语言
    is_active: bool = Field(default=True)

    # 审计字段
    created_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now()}
    )
    updated_at: Optional[datetime] = Field(
        default=None,
        sa_column_kwargs={"server_default": func.now(), "onupdate": func.now()}
    )
