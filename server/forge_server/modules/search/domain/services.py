# Search Domain - Domain Services
# 搜索领域服务

from sqlmodel import Session, select, func, text
from typing import List, Dict, Any, Optional
from datetime import datetime
import uuid
import time

from forge_server.modules.search.models import SearchIndex, SearchAuditLog
from forge_server.modules.search.schemas import (
    SearchRequest,
    SearchResponse,
    SearchResultItem,
    PaginationInfo,
    ResponseMeta,
    SearchMetadata,
    EntityType,
    IndexBuildRequest,
    IndexBuildResponse,
)
from forge_server.modules.search.domain.value_objects import QueryParser, FilterTranslator, ScoreCalculator


class SearchIndexBuilder:
    """搜索索引构建服务

    职责：
    - 将业务实体转换为搜索索引
    - 构建search_vector全文索引
    - 构建indexed_data结构化索引

    注意：当前版本不接入实际业务，仅提供接口定义
    """

    def build_from_entity(
        self,
        session: Session,
        entity_type: EntityType,
        entity_id: str,
        entity_data: Dict[str, Any]
    ) -> SearchIndex:
        """从业务实体构建搜索索引

        Args:
            session: 数据库会话
            entity_type: 实体类型
            entity_id: 实体ID
            entity_data: 实体数据字典
                {
                    'text_fields': {'name': '项目A', 'code': 'PRJ001'},
                    'numeric_fields': {'budget': 100000},
                    'date_fields': {'start_date': '2024-01-15'},
                    'array_fields': {'pm_lead_ids': ['user1', 'user2']},
                    'tree_paths': {'department_path': '1.2.5'}
                }

        Returns:
            SearchIndex实例
        """
        # 1. 提取文本字段用于全文搜索
        text_fields = entity_data.get('text_fields', {})
        search_text = ' '.join([str(v) for v in text_fields.values() if v])

        # 2. 构建search_vector（使用PostgreSQL函数）
        # 注意：这里使用简化版，生产环境应使用中文分词配置
        search_vector = self._build_search_vector(session, search_text)

        # 3. 计算业务权重
        rank_weight = self._calculate_rank_weight(entity_type, entity_data)

        # 4. 生成权限标签
        permission_tags = self._generate_permission_tags(entity_type, entity_data)

        # 5. 创建SearchIndex实例
        search_index = SearchIndex(
            id=str(uuid.uuid4()),
            entity_type=entity_type.value,
            entity_id=entity_id,
            search_vector=search_vector,
            indexed_data=entity_data,
            rank_weight=rank_weight,
            permission_tags=permission_tags,
            indexed_at=datetime.now(),
            version=1,
            is_active=True
        )

        return search_index

    def batch_build(
        self,
        session: Session,
        build_request: IndexBuildRequest
    ) -> IndexBuildResponse:
        """批量构建索引

        注意：当前版本为示例实现，不接入实际业务数据
        """
        start_time = time.time()

        total_requested = len(build_request.entity_ids)
        total_built = 0
        total_failed = 0
        errors = []

        for entity_id in build_request.entity_ids:
            try:
                # TODO: 从原始表获取实体数据
                # 当前示例：使用空数据
                entity_data = {
                    'text_fields': {'name': f'示例实体 {entity_id}'},
                    'numeric_fields': {},
                    'date_fields': {},
                    'array_fields': {},
                    'tree_paths': {}
                }

                # 检查是否已存在索引
                existing = session.exec(
                    select(SearchIndex).where(
                        SearchIndex.entity_type == build_request.entity_type.value,
                        SearchIndex.entity_id == entity_id
                    )
                ).first()

                if existing and not build_request.force_rebuild:
                    # 跳过已存在的索引
                    continue

                # 构建索引
                search_index = self.build_from_entity(
                    session,
                    build_request.entity_type,
                    entity_id,
                    entity_data
                )

                if existing:
                    # 更新现有索引
                    existing.search_vector = search_index.search_vector
                    existing.indexed_data = search_index.indexed_data
                    existing.rank_weight = search_index.rank_weight
                    existing.permission_tags = search_index.permission_tags
                    existing.indexed_at = datetime.now()
                    existing.version += 1
                else:
                    # 新增索引
                    session.add(search_index)

                total_built += 1

            except Exception as e:
                total_failed += 1
                errors.append(f"实体 {entity_id} 构建失败: {str(e)}")

        # 提交事务
        try:
            session.commit()
        except Exception as e:
            session.rollback()
            errors.append(f"提交失败: {str(e)}")

        build_time_ms = int((time.time() - start_time) * 1000)

        return IndexBuildResponse(
            total_requested=total_requested,
            total_built=total_built,
            total_failed=total_failed,
            build_time_ms=build_time_ms,
            errors=errors
        )

    @staticmethod
    def _build_search_vector(session: Session, text: str) -> Optional[str]:
        """构建PostgreSQL tsvector

        注意：这里返回文本，实际插入时PostgreSQL会转换为tsvector类型
        """
        if not text:
            return None

        # 使用PostgreSQL的to_tsvector函数
        # 注意：需要安装中文分词扩展（如pg_jieba或zhparser）
        # 这里使用简单配置'simple'，生产环境应使用'chinese_zh'
        try:
            result = session.exec(
                text("SELECT to_tsvector('simple', :text)"),
                params={"text": text}
            ).first()
            return result[0] if result else None
        except Exception:
            # 如果PostgreSQL函数调用失败，返回None
            return None

    @staticmethod
    def _calculate_rank_weight(entity_type: EntityType, entity_data: Dict[str, Any]) -> float:
        """计算业务权重

        权重范围：1.0 - 10.0
        """
        # 基础权重
        base_weight = 5.0

        # 根据实体类型调整
        type_weights = {
            EntityType.PROJECT: 8.0,      # 项目优先级高
            EntityType.WORK_UNIT: 6.0,    # 工作单元次之
            EntityType.USER: 4.0,          # 用户
            EntityType.VENDOR: 4.0         # 供应商
        }

        weight = type_weights.get(entity_type, base_weight)

        # TODO: 根据业务字段进一步调整权重
        # 例如：紧急任务、关键项目等

        return weight

    @staticmethod
    def _generate_permission_tags(entity_type: EntityType, entity_data: Dict[str, Any]) -> List[str]:
        """生成权限标签

        权限标签用于快速过滤用户可见的数据
        """
        tags = ["public"]  # 默认公开

        # TODO: 根据业务规则生成权限标签
        # 例如：
        # - dept:tech (技术部可见)
        # - project:PRJ001 (项目成员可见)
        # - role:admin (管理员可见)

        return tags


class SearchQueryExecutor:
    """搜索查询执行服务

    职责：
    - 执行搜索请求
    - 构建SQL查询
    - 计算相关性评分
    - 组装响应结果
    """

    def execute(self, session: Session, request: SearchRequest) -> SearchResponse:
        """执行搜索查询

        Args:
            session: 数据库会话
            request: 搜索请求

        Returns:
            搜索响应
        """
        start_time = time.time()

        # 1. 解析查询
        parsed_query = QueryParser.parse(request.query)

        # 2. 构建基础查询
        query = self._build_base_query(request, parsed_query)

        # 3. 应用过滤器
        query = self._apply_filters(query, request.filters)

        # 4. 应用权限过滤
        query = self._apply_permission_filter(query, request.context)

        # 5. 计算总数
        total = session.exec(
            select(func.count()).select_from(query.subquery())
        ).one()

        # 6. 应用排序
        query = self._apply_sorting(query, request.sort, parsed_query.get('tsquery'))

        # 7. 应用分页
        query = self._apply_pagination(query, request.pagination)

        # 8. 执行查询
        results = session.exec(query).all()

        # 9. 组装结果
        result_items = self._build_result_items(
            results,
            parsed_query,
            request.options.highlight
        )

        # 10. 计算查询耗时
        query_time_ms = int((time.time() - start_time) * 1000)

        # 11. 记录审计日志
        self._log_search(session, request, len(result_items), total, query_time_ms)

        # 12. 构建响应
        total_pages = (total + request.pagination.page_size - 1) // request.pagination.page_size

        return SearchResponse(
            data=result_items,
            pagination=PaginationInfo(
                total=total,
                page=request.pagination.page,
                page_size=request.pagination.page_size,
                total_pages=total_pages,
                next_cursor=None  # TODO: 实现游标分页
            ),
            facets=None,  # TODO: 实现分面统计
            aggregations=None,  # TODO: 实现聚合统计
            suggestions=None,  # TODO: 实现搜索建议
            meta=ResponseMeta(
                query_time_ms=query_time_ms,
                total_hits=total,
                index_version="1.0",
                warnings=[]
            )
        )

    def _build_base_query(self, request: SearchRequest, parsed_query: Dict[str, Any]):
        """构建基础查询"""
        query = select(SearchIndex).where(SearchIndex.is_active == True)

        # 过滤实体类型
        entity_types = [et.value for et in request.context.entity_types]
        query = query.where(SearchIndex.entity_type.in_(entity_types))

        # 全文搜索条件
        tsquery = parsed_query.get('tsquery')
        if tsquery:
            # 使用PostgreSQL全文搜索
            query = query.where(
                text(f"search_vector @@ to_tsquery('simple', :tsquery)")
            ).params(tsquery=tsquery)

        return query

    def _apply_filters(self, query, filters: List):
        """应用过滤器"""
        for filter_obj in filters:
            translated = FilterTranslator.translate(filter_obj)
            # TODO: 将翻译后的SQL条件应用到查询
            # 这里需要更复杂的逻辑来处理不同的操作符

        return query

    def _apply_permission_filter(self, query, context):
        """应用权限过滤"""
        # TODO: 根据用户权限过滤数据
        # 示例：query = query.where(SearchIndex.permission_tags.contains(["public"]))
        return query

    def _apply_sorting(self, query, sort_rules: List, tsquery: Optional[str]):
        """应用排序"""
        if tsquery:
            # 如果有全文搜索，按相关性排序
            query = query.order_by(
                text(f"ts_rank(search_vector, to_tsquery('simple', :tsquery)) DESC")
            ).params(tsquery=tsquery)

        # 应用自定义排序规则
        for sort_rule in sort_rules:
            # TODO: 实现自定义排序
            pass

        # 默认按权重排序
        query = query.order_by(SearchIndex.rank_weight.desc())

        return query

    def _apply_pagination(self, query, pagination):
        """应用分页"""
        offset = (pagination.page - 1) * pagination.page_size
        query = query.offset(offset).limit(pagination.page_size)
        return query

    def _build_result_items(
        self,
        results: List[SearchIndex],
        parsed_query: Dict[str, Any],
        highlight: bool
    ) -> List[SearchResultItem]:
        """组装结果项"""
        items = []

        for result in results:
            # 计算评分
            score = ScoreCalculator.calculate(
                ts_rank=0.8,  # TODO: 从SQL查询中获取实际ts_rank
                rank_weight=result.rank_weight,
                days_since_update=0,  # TODO: 计算实际天数
                is_owner=False,
                is_same_dept=False
            )

            # 生成高亮
            highlights = {}
            if highlight and result.indexed_data:
                text_fields = result.indexed_data.get('text_fields', {})
                for field, value in text_fields.items():
                    # TODO: 使用PostgreSQL ts_headline生成实际高亮
                    highlights[field] = str(value)

            # 构建快照（核心字段）
            snapshot = result.indexed_data if result.indexed_data else {}

            items.append(SearchResultItem(
                entity_type=EntityType(result.entity_type),
                entity_id=result.entity_id,
                score=score,
                matched_fields=list(highlights.keys()),
                highlights=highlights,
                snapshot=snapshot,
                search_metadata=SearchMetadata(
                    rank_reason="基于文本相关性和业务权重",
                    permission_level="public",
                    last_updated=result.updated_at
                )
            ))

        return items

    def _log_search(
        self,
        session: Session,
        request: SearchRequest,
        results_returned: int,
        total_hits: int,
        query_time_ms: int
    ):
        """记录搜索审计日志"""
        audit_log = SearchAuditLog(
            id=str(uuid.uuid4()),
            query_text=request.query.text,
            entity_types=[et.value for et in request.context.entity_types],
            filters_applied={"filters": [f.dict() for f in request.filters]},
            user_id=request.context.user_id,
            department_id=None,  # TODO: 从用户信息获取
            business_scene=request.context.business_scene,
            query_time_ms=query_time_ms,
            total_hits=total_hits,
            results_returned=results_returned,
            cache_hit=False
        )

        session.add(audit_log)
        session.commit()
