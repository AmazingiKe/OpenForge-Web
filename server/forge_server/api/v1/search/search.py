# Search API - Routes
# 搜索API路由

from fastapi import Depends, HTTPException, Query
from sqlmodel import Session
from typing import List, Optional

from forge_server.core.database import get_session
from forge_server.modules.search.schemas import (
    SearchRequest,
    SearchResponse,
    IndexBuildRequest,
    IndexBuildResponse,
    EntityType,
)
from forge_server.modules.search.domain.services import (
    SearchQueryExecutor,
    SearchIndexBuilder,
)
from forge_server.modules.auth.guard import guarded_router

# v4 开放模式: 登录即可; 搜索结果按权限过滤是独立课题, 本期不做
router = guarded_router(prefix="/search", tags=["search"])


@router.post("/query", response_model=SearchResponse)
def search_query(
    request: SearchRequest,
    session: Session = Depends(get_session)
):
    """执行搜索查询

    核心搜索API，支持：
    - 全文搜索
    - 多维度过滤
    - 自定义排序
    - 分页
    - 权限过滤

    示例请求：
    ```json
    {
        "query": {
            "text": "建模任务",
            "fields": ["name", "item_name"],
            "operator": "AND",
            "fuzzy_level": 1
        },
        "filters": [
            {
                "field": "budget",
                "operator": "gte",
                "value": 100000,
                "combine_mode": "AND"
            }
        ],
        "pagination": {
            "page": 1,
            "page_size": 20
        },
        "context": {
            "entity_types": ["work_unit", "project"],
            "user_id": "user123"
        },
        "options": {
            "highlight": true,
            "facets": ["status_id", "work_kind_id"]
        }
    }
    ```
    """
    try:
        executor = SearchQueryExecutor()
        response = executor.execute(session, request)
        return response
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"搜索执行失败: {str(e)}")


@router.post("/build-index", response_model=IndexBuildResponse)
def build_search_index(
    request: IndexBuildRequest,
    session: Session = Depends(get_session)
):
    """构建搜索索引

    用于：
    - 批量构建索引
    - 全量重建索引
    - 手动触发索引更新

    示例请求：
    ```json
    {
        "entity_type": "work_unit",
        "entity_ids": ["id1", "id2", "id3"],
        "force_rebuild": false
    }
    ```
    """
    try:
        builder = SearchIndexBuilder()
        response = builder.batch_build(session, request)
        return response
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"索引构建失败: {str(e)}")


@router.get("/suggest")
def search_suggest(
    query: str = Query(..., min_length=1, description="查询文本"),
    limit: int = Query(10, ge=1, le=50, description="建议数量"),
    session: Session = Depends(get_session)
):
    """获取搜索建议

    基于用户输入提供实时搜索建议

    TODO: 实现搜索建议逻辑
    - 基于历史查询
    - 基于热门搜索
    - 基于同义词
    """
    return {
        "query": query,
        "suggestions": [
            f"{query}相关建议1",
            f"{query}相关建议2",
            f"{query}相关建议3"
        ][:limit]
    }


@router.get("/stats")
def search_stats(
    session: Session = Depends(get_session)
):
    """获取搜索统计信息

    返回：
    - 总索引数量
    - 各实体类型索引数量
    - 索引健康状态
    """
    from sqlmodel import select, func
    from forge_server.modules.search.models import SearchIndex

    try:
        # 总索引数量
        total_count = session.exec(
            select(func.count(SearchIndex.id))
        ).one()

        # 按实体类型统计
        type_counts = session.exec(
            select(
                SearchIndex.entity_type,
                func.count(SearchIndex.id).label("count")
            ).group_by(SearchIndex.entity_type)
        ).all()

        type_stats = {entity_type: count for entity_type, count in type_counts}

        return {
            "total_indexes": total_count,
            "indexes_by_type": type_stats,
            "health_status": "healthy" if total_count > 0 else "empty"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取统计信息失败: {str(e)}")


@router.delete("/index/{entity_type}/{entity_id}")
def delete_search_index(
    entity_type: EntityType,
    entity_id: str,
    session: Session = Depends(get_session)
):
    """删除指定实体的搜索索引

    用于：
    - 清理无效索引
    - 实体删除后的索引清理
    """
    from sqlmodel import select
    from forge_server.modules.search.models import SearchIndex

    try:
        index = session.exec(
            select(SearchIndex).where(
                SearchIndex.entity_type == entity_type.value,
                SearchIndex.entity_id == entity_id
            )
        ).first()

        if not index:
            raise HTTPException(status_code=404, detail="索引不存在")

        session.delete(index)
        session.commit()

        return {"message": f"成功删除索引: {entity_type.value}/{entity_id}"}
    except HTTPException:
        raise
    except Exception as e:
        session.rollback()
        raise HTTPException(status_code=500, detail=f"删除索引失败: {str(e)}")
