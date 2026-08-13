# 搜索模块使用文档
# Search Module Documentation

## 概述

搜索模块是一个独立的业务域，提供企业级搜索能力，支持全文搜索、多维度过滤、权限控制等功能。

## 架构设计

### 模块结构

```
server/forge_server/modules/search/
├── __init__.py                 # 模块导出
├── models.py                   # 数据模型（SearchIndex, SearchAuditLog, SearchSynonym）
├── schemas.py                  # 请求/响应Schema
├── init_db.py                  # 数据库初始化脚本
└── domain/                     # 领域层
    ├── __init__.py
    ├── value_objects.py        # 值对象（QueryParser, FilterTranslator, ScoreCalculator）
    └── services.py             # 领域服务（SearchIndexBuilder, SearchQueryExecutor）

server/forge_server/api/v1/search/
├── __init__.py
└── search.py                   # 搜索API路由
```

### 核心组件

#### 1. SearchIndex（搜索索引聚合根）

存储各业务实体的搜索索引数据：

- `entity_type`: 实体类型（project/work_unit/user/vendor）
- `entity_id`: 关联到原始表的ID
- `search_vector`: PostgreSQL tsvector全文索引
- `indexed_data`: JSONB结构化数据，包含：
  - `text_fields`: 文本字段（name, code等）
  - `numeric_fields`: 数值字段（budget, quantity等）
  - `date_fields`: 日期字段（start_date等）
  - `array_fields`: 数组字段（pm_lead_ids等）
  - `tree_paths`: 树形路径（department_path等）
- `rank_weight`: 业务权重（1-10）
- `permission_tags`: 权限标签数组

#### 2. 领域服务

**SearchIndexBuilder（索引构建服务）**

- `build_from_entity()`: 从业务实体构建索引
- `batch_build()`: 批量构建索引

**SearchQueryExecutor（查询执行服务）**

- `execute()`: 执行搜索查询
- 支持全文搜索、多维过滤、权限控制、分页

#### 3. 值对象

**QueryParser（查询解析器）**

- 解析原始查询文本
- 分词和标准化
- 转换为PostgreSQL tsquery格式

**FilterTranslator（过滤器翻译器）**

- 将SearchFilter转换为SQL WHERE子句
- 处理JSONB路径查询

**ScoreCalculator（评分计算器）**

- 计算综合评分（文本相关性40% + 业务优先级30% + 时效性20% + 用户相关性10%）

## API接口

### 1. 搜索查询

```http
POST /api/v1/search/query
Content-Type: application/json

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

**响应示例：**

```json
{
  "data": [
    {
      "entity_type": "work_unit",
      "entity_id": "uuid-xxx",
      "score": 85.5,
      "matched_fields": ["name", "item_name"],
      "highlights": {
        "name": "智能<em>建模</em>任务"
      },
      "snapshot": {
        "text_fields": {
          "name": "智能建模任务",
          "code": "WU001"
        },
        "numeric_fields": {
          "budget": 150000
        }
      },
      "metadata": {
        "rank_reason": "基于文本相关性和业务权重",
        "permission_level": "public",
        "last_updated": "2024-01-30T10:00:00Z"
      }
    }
  ],
  "pagination": {
    "total": 100,
    "page": 1,
    "page_size": 20,
    "total_pages": 5
  },
  "meta": {
    "query_time_ms": 150,
    "total_hits": 100,
    "index_version": "1.0",
    "warnings": []
  }
}
```

### 2. 构建索引

```http
POST /api/v1/search/build-index
Content-Type: application/json

{
  "entity_type": "work_unit",
  "entity_ids": ["id1", "id2", "id3"],
  "force_rebuild": false
}
```

### 3. 搜索建议

```http
GET /api/v1/search/suggest?query=建模&limit=10
```

### 4. 搜索统计

```http
GET /api/v1/search/stats
```

**响应示例：**

```json
{
  "total_indexes": 1500,
  "indexes_by_type": {
    "work_unit": 1000,
    "project": 300,
    "user": 150,
    "vendor": 50
  },
  "health_status": "healthy"
}
```

### 5. 删除索引

```http
DELETE /api/v1/search/index/{entity_type}/{entity_id}
```

## 过滤操作符

| 操作符 | 说明 | 示例 |
|-------|------|------|
| `eq` | 等于 | `{"field": "status", "operator": "eq", "value": "active"}` |
| `neq` | 不等于 | `{"field": "status", "operator": "neq", "value": "deleted"}` |
| `gt` | 大于 | `{"field": "budget", "operator": "gt", "value": 100000}` |
| `gte` | 大于等于 | `{"field": "budget", "operator": "gte", "value": 100000}` |
| `lt` | 小于 | `{"field": "quantity", "operator": "lt", "value": 100}` |
| `lte` | 小于等于 | `{"field": "quantity", "operator": "lte", "value": 100}` |
| `in` | 在列表中 | `{"field": "status", "operator": "in", "value": ["active", "pending"]}` |
| `not_in` | 不在列表中 | `{"field": "status", "operator": "not_in", "value": ["deleted"]}` |
| `contains` | 包含 | `{"field": "pm_lead_ids", "operator": "contains", "value": "user123"}` |
| `range` | 范围查询 | `{"field": "budget", "operator": "range", "value": [10000, 50000]}` |
| `is_null` | 为空 | `{"field": "description", "operator": "is_null"}` |
| `is_not_null` | 不为空 | `{"field": "description", "operator": "is_not_null"}` |

## 部署指南

### 1. 安装依赖

确保PostgreSQL已安装并启动。

### 2. 初始化数据库

```bash
# 方式1：运行初始化脚本
python -m forge_server.modules.search.init_db

# 方式2：在应用启动时自动创建（如果使用SQLModel.metadata.create_all）
```

### 3. 安装PostgreSQL中文分词扩展（可选，推荐）

**方案1：pg_jieba（推荐）**

```bash
git clone https://github.com/jaiminpan/pg_jieba
cd pg_jieba
make && make install
```

然后在PostgreSQL中执行：

```sql
CREATE EXTENSION pg_jieba;

-- 创建中文分词配置
CREATE TEXT SEARCH CONFIGURATION chinese_zh (COPY = simple);
ALTER TEXT SEARCH CONFIGURATION chinese_zh
  ALTER MAPPING FOR word WITH jieba_stem;
```

**方案2：zhparser**

```bash
git clone https://github.com/amutu/zhparser
cd zhparser
make && make install
```

然后在PostgreSQL中执行：

```sql
CREATE EXTENSION zhparser;
```

### 4. 更新代码使用中文分词

将 `domain/services.py` 中的 `'simple'` 替换为 `'chinese_zh'`：

```python
# 修改前
text("SELECT to_tsvector('simple', :text)")

# 修改后
text("SELECT to_tsvector('chinese_zh', :text)")
```

## 性能优化建议

### 1. 索引优化

搜索模块已创建以下索引：

- `idx_search_vector_gin`: GIN索引，用于全文搜索（核心）
- `idx_indexed_data_gin`: GIN索引，用于JSONB查询
- `idx_entity_type_rank`: BTREE索引，用于排序
- `idx_indexed_at`: BTREE索引，用于增量更新
- `idx_entity_unique`: 唯一索引

### 2. 查询优化

- 使用分页避免一次性加载大量数据
- 合理设置 `page_size`（推荐20-50）
- 使用 `facets` 进行分面统计而不是多次查询

### 3. 缓存策略

- 对热门查询启用Redis缓存（TTL: 5-30分钟）
- 缓存分面统计结果
- 缓存用户最近搜索历史

## 扩展方向

### 1. 接入实际业务

当前版本为独立模块，未接入业务数据。后续可以：

- 监听领域事件（WorkUnitCreated, ProjectUpdated等）
- 自动构建索引
- 实时同步数据

### 2. 高级功能

- 同义词扩展（使用SearchSynonym表）
- 拼音搜索支持
- 搜索建议（基于历史查询）
- 分面统计（facets）
- 聚合统计（aggregations）

### 3. 性能扩展

- 引入Meilisearch或TypeSense
- 实现搜索结果缓存
- 异步索引构建

## 注意事项

1. **权限控制**：当前 `permission_tags` 为示例实现，需根据实际业务规则生成
2. **中文分词**：默认使用 `simple` 配置，生产环境建议安装 pg_jieba
3. **评分算法**：`ScoreCalculator` 中的权重可根据业务调整
4. **数据一致性**：索引与原始数据的同步机制需要通过事件驱动实现

## 测试示例

```python
# 测试搜索查询
import requests

response = requests.post("http://localhost:8000/api/v1/search/query", json={
    "query": {
        "text": "测试项目",
        "operator": "AND",
        "fuzzy_level": 1
    },
    "pagination": {
        "page": 1,
        "page_size": 10
    },
    "context": {
        "entity_types": ["project"]
    },
    "options": {
        "highlight": true
    }
})

print(response.json())
```

## 故障排查

### 问题1：搜索无结果

- 检查索引是否已构建（GET /api/v1/search/stats）
- 检查 `is_active` 字段是否为 true
- 检查权限过滤是否过于严格

### 问题2：查询速度慢

- 检查GIN索引是否已创建
- 使用 EXPLAIN ANALYZE 分析SQL查询计划
- 考虑增加 `rank_weight` 索引

### 问题3：中文分词效果差

- 确认是否安装了中文分词扩展
- 检查分词配置是否正确
- 考虑使用 pg_jieba 替代 zhparser
