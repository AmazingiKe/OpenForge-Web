# Search Module - Schemas
# 搜索请求/响应数据模型

from sqlmodel import SQLModel
from pydantic import Field, validator
from typing import Optional, List, Dict, Any, Literal
from datetime import datetime
from enum import Enum


# ========== 枚举类型定义 ==========

class EntityType(str, Enum):
    """可搜索的实体类型"""
    PROJECT = "project"
    WORK_UNIT = "work_unit"
    USER = "user"
    VENDOR = "vendor"


class FilterOperator(str, Enum):
    """过滤器操作符"""
    EQ = "eq"              # 等于
    NEQ = "neq"            # 不等于
    GT = "gt"              # 大于
    GTE = "gte"            # 大于等于
    LT = "lt"              # 小于
    LTE = "lte"            # 小于等于
    IN = "in"              # 在列表中
    NOT_IN = "not_in"      # 不在列表中
    CONTAINS = "contains"  # 包含（数组、文本）
    RANGE = "range"        # 范围查询
    IS_NULL = "is_null"    # 为空
    IS_NOT_NULL = "is_not_null"  # 不为空


class SortDirection(str, Enum):
    """排序方向"""
    ASC = "asc"
    DESC = "desc"


class QueryMode(str, Enum):
    """查询模式"""
    EXACT = "exact"        # 精确匹配
    FUZZY = "fuzzy"        # 模糊匹配（包含拼音）
    SEMANTIC = "semantic"  # 语义搜索（未来扩展）


# ========== 值对象 ==========

class SearchQuery(SQLModel):
    """搜索查询值对象

    职责：封装查询词和查询模式
    """
    text: str = Field(description="查询文本")
    fields: Optional[List[str]] = Field(
        default=None,
        description="指定搜索字段，如 ['name', 'code', 'item_name']。为空则搜索所有文本字段"
    )
    operator: Literal["AND", "OR"] = Field(
        default="AND",
        description="多词组合方式"
    )
    fuzzy_level: int = Field(
        default=1,
        ge=0,
        le=2,
        description="模糊程度：0=精确, 1=拼音, 2=语义"
    )

    @validator("text")
    def validate_text(cls, v):
        if not v or not v.strip():
            raise ValueError("查询文本不能为空")
        return v.strip()


class SearchFilter(SQLModel):
    """搜索过滤器值对象

    职责：封装单个过滤条件
    """
    field: str = Field(description="字段路径，如 'budget' 或 'indexed_data.budget'")
    operator: FilterOperator = Field(description="操作符")
    value: Any = Field(description="过滤值")
    combine_mode: Literal["AND", "OR"] = Field(
        default="AND",
        description="与其他过滤器的组合方式"
    )

    class Config:
        use_enum_values = True


class SortRule(SQLModel):
    """排序规则值对象"""
    field: str = Field(description="排序字段")
    direction: SortDirection = Field(default=SortDirection.DESC, description="排序方向")
    priority: int = Field(
        default=0,
        description="排序优先级，数字越小优先级越高"
    )

    class Config:
        use_enum_values = True


class Pagination(SQLModel):
    """分页参数"""
    page: int = Field(default=1, ge=1, description="页码，从1开始")
    page_size: int = Field(default=20, ge=1, le=100, description="每页数量，最大100")
    cursor: Optional[str] = Field(default=None, description="游标（深度分页）")


class SearchContext(SQLModel):
    """搜索上下文

    职责：封装用户权限和业务场景
    """
    entity_types: List[EntityType] = Field(
        default_factory=lambda: [EntityType.WORK_UNIT],
        description="要搜索的实体类型"
    )
    user_id: Optional[str] = Field(default=None, description="用户ID（用于权限过滤）")
    department_scope: Optional[List[str]] = Field(
        default=None,
        description="部门范围（用于数据权限）"
    )
    business_scene: Optional[str] = Field(
        default=None,
        description="业务场景标识，如 'work_assign', 'budget_review'"
    )

    class Config:
        use_enum_values = True


class SearchOptions(SQLModel):
    """搜索选项"""
    highlight: bool = Field(default=True, description="是否高亮显示")
    facets: Optional[List[str]] = Field(
        default=None,
        description="分面统计字段，如 ['status_id', 'work_kind_id']"
    )
    include_aggregations: bool = Field(
        default=False,
        description="是否包含聚合统计"
    )
    search_timeout_ms: int = Field(
        default=3000,
        ge=100,
        le=10000,
        description="搜索超时时间（毫秒）"
    )


# ========== 请求模型 ==========

class SearchRequest(SQLModel):
    """搜索请求（标准化输入）

    符合系统Schema五分类中的Create模式
    """
    query: SearchQuery = Field(description="查询条件")
    filters: Optional[List[SearchFilter]] = Field(
        default_factory=list,
        description="过滤条件列表"
    )
    sort: Optional[List[SortRule]] = Field(
        default_factory=list,
        description="排序规则列表"
    )
    pagination: Pagination = Field(
        default_factory=Pagination,
        description="分页参数"
    )
    context: SearchContext = Field(
        default_factory=SearchContext,
        description="搜索上下文"
    )
    options: SearchOptions = Field(
        default_factory=SearchOptions,
        description="搜索选项"
    )


# ========== 响应模型 ==========

class SearchMetadata(SQLModel):
    """搜索结果元数据"""
    rank_reason: Optional[str] = Field(default=None, description="排名原因说明")
    permission_level: Optional[str] = Field(default=None, description="权限级别")
    last_updated: Optional[datetime] = Field(default=None, description="最后更新时间")


class SearchResultItem(SQLModel):
    """单条搜索结果

    符合系统Schema五分类中的Response模式
    """
    entity_type: EntityType = Field(description="实体类型")
    entity_id: str = Field(description="实体ID")
    score: float = Field(description="相关性评分 0-100")
    matched_fields: List[str] = Field(
        default_factory=list,
        description="匹配到的字段列表"
    )
    highlights: Dict[str, str] = Field(
        default_factory=dict,
        description="高亮内容，如 {'name': '智能<em>搜索</em>'}"
    )
    snapshot: Dict[str, Any] = Field(
        default_factory=dict,
        description="核心字段快照（类似WorkUnitView）"
    )
    search_metadata: Optional[SearchMetadata] = Field(
        default=None,
        alias="metadata",
        description="元数据（避免与 SQLModel.metadata 冲突）"
    )

    model_config = {"use_enum_values": True, "populate_by_name": True}


class PaginationInfo(SQLModel):
    """分页信息"""
    total: int = Field(description="总记录数")
    page: int = Field(description="当前页码")
    page_size: int = Field(description="每页数量")
    total_pages: int = Field(description="总页数")
    next_cursor: Optional[str] = Field(default=None, description="下一页游标")


class FacetItem(SQLModel):
    """分面项"""
    value: str = Field(description="分面值")
    count: int = Field(description="数量")


class ResponseMeta(SQLModel):
    """响应元数据"""
    query_time_ms: int = Field(description="查询耗时（毫秒）")
    total_hits: int = Field(description="总命中数")
    index_version: Optional[str] = Field(default=None, description="索引版本")
    warnings: List[str] = Field(default_factory=list, description="警告信息")


class SearchResponse(SQLModel):
    """搜索响应（标准化输出）

    符合系统Schema五分类中的Response模式
    """
    data: List[SearchResultItem] = Field(
        default_factory=list,
        description="搜索结果列表"
    )
    pagination: PaginationInfo = Field(description="分页信息")
    facets: Optional[Dict[str, List[FacetItem]]] = Field(
        default=None,
        description="分面统计"
    )
    aggregations: Optional[Dict[str, Any]] = Field(
        default=None,
        description="聚合统计"
    )
    suggestions: Optional[List[str]] = Field(
        default=None,
        description="搜索建议词"
    )
    meta: ResponseMeta = Field(description="响应元数据")


# ========== 索引构建相关模型 ==========

class IndexBuildRequest(SQLModel):
    """索引构建请求"""
    entity_type: EntityType = Field(description="实体类型")
    entity_ids: List[str] = Field(description="实体ID列表")
    force_rebuild: bool = Field(
        default=False,
        description="是否强制重建（覆盖已存在的索引）"
    )

    class Config:
        use_enum_values = True


class IndexBuildResponse(SQLModel):
    """索引构建响应"""
    total_requested: int = Field(description="请求构建数量")
    total_built: int = Field(description="实际构建数量")
    total_failed: int = Field(description="失败数量")
    build_time_ms: int = Field(description="构建耗时（毫秒）")
    errors: List[str] = Field(default_factory=list, description="错误信息")
