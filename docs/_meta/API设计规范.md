# API 设计规范

## 核心原则

### 1. 简单 (Simplicity)
**API 应该简单到不需要文档也能猜到用法。**

```
# 好：直观的端点
GET  /projects/{id}/tasks     # 获取项目的任务
POST /tasks                    # 创建任务
PATCH /tasks/{id}              # 更新任务

# 差：不直观的设计
GET /api/v1/getTasksByProjectId?projectId=xxx
POST /api/v1/taskOperations?action=create
```

### 2. 一致性 (Consistency)
**相同的模式在所有端点保持一致。**

```
# 所有资源遵循相同的 CRUD 模式
GET    /resources          # 列表
GET    /resources/{id}     # 详情
POST   /resources          # 创建
PATCH  /resources/{id}     # 部分更新
DELETE /resources/{id}     # 删除
```

### 3. 显式优于隐式 (Explicit over Implicit)
**参数和响应应该明确，不依赖隐藏的约定。**

```python
# 差：隐式行为
GET /tasks  # 默认只返回 active 任务？还是全部？

# 好：显式参数
GET /tasks?is_active=true
GET /tasks?status=active,pending
```

## URL 设计

### 资源命名
```
# 使用名词复数
✅ /users, /projects, /tasks
❌ /user, /getProjects, /createTask

# 使用连字符分隔
✅ /work-units, /time-spans
❌ /workUnits, /work_units
```

### 层级关系
```
# 表示从属关系
GET /projects/{project_id}/tasks          # 项目下的任务
GET /users/{user_id}/rates                # 用户的费率

# 避免过深嵌套（最多 2 层）
❌ /projects/{id}/tasks/{id}/comments/{id}/replies
✅ /task-comments/{id}/replies
```

### 查询参数
```
# 分页
?page=1&page_size=20
?offset=0&limit=20

# 过滤
?status=active
?project_id=xxx
?created_after=2026-01-01

# 排序
?sort=created_at
?sort=-created_at  # 降序

# 字段选择（可选）
?fields=id,name,status
```

## HTTP 方法

| 方法 | 用途 | 幂等 | 安全 |
|------|------|------|------|
| GET | 读取资源 | ✅ | ✅ |
| POST | 创建资源 | ❌ | ❌ |
| PUT | 完整替换资源 | ✅ | ❌ |
| PATCH | 部分更新资源 | ✅ | ❌ |
| DELETE | 删除资源 | ✅ | ❌ |

### PATCH vs PUT
```python
# PUT: 完整替换（需要发送所有字段）
PUT /tasks/123
{
    "name": "新名称",
    "status": "active",
    "project_id": "xxx",
    "assignee_id": "xxx"
    # 所有字段...
}

# PATCH: 部分更新（只发送要改的字段）
PATCH /tasks/123
{
    "name": "新名称"
}
```

## 请求/响应格式

### 请求体
```json
// 创建任务
POST /tasks
{
    "name": "任务名称",
    "projectId": "project-uuid",
    "assigneeId": "user-uuid",     // 可选字段
    "startDate": "2026-02-06"      // ISO 8601 日期
}
```

### 响应体

**单个资源**:
```json
{
    "id": "task-uuid",
    "name": "任务名称",
    "projectId": "project-uuid",
    "status": "active",
    "createdAt": "2026-02-06T10:00:00Z",
    "updatedAt": "2026-02-06T10:00:00Z"
}
```

**资源列表**:
```json
{
    "data": [
        { "id": "1", "name": "任务1" },
        { "id": "2", "name": "任务2" }
    ],
    "total": 100,
    "page": 1,
    "pageSize": 20
}
```

### 命名转换
- **数据库/后端**: `snake_case` (`project_id`, `created_at`)
- **API/前端**: `camelCase` (`projectId`, `createdAt`)
- **转换层**: 在 API 边界统一处理

## 状态码

### 成功响应
| 状态码 | 场景 |
|--------|------|
| 200 OK | 读取、更新成功 |
| 201 Created | 创建成功 |
| 204 No Content | 删除成功 |

### 客户端错误
| 状态码 | 场景 |
|--------|------|
| 400 Bad Request | 请求格式错误 |
| 401 Unauthorized | 未认证 |
| 403 Forbidden | 无权限 |
| 404 Not Found | 资源不存在 |
| 409 Conflict | 资源冲突 |
| 422 Unprocessable Entity | 验证失败 |

### 服务端错误
| 状态码 | 场景 |
|--------|------|
| 500 Internal Server Error | 服务器错误 |
| 503 Service Unavailable | 服务不可用 |

## 错误响应

### 标准格式
```json
{
    "error": {
        "code": "VALIDATION_ERROR",
        "message": "请求验证失败",
        "details": [
            {
                "field": "email",
                "code": "invalid_format",
                "message": "邮箱格式不正确"
            },
            {
                "field": "name",
                "code": "required",
                "message": "名称为必填项"
            }
        ]
    }
}
```

### 错误码规范
```
# 格式: DOMAIN_ERROR_TYPE
TASK_NOT_FOUND
USER_ALREADY_EXISTS
PROJECT_BUDGET_EXCEEDED
VALIDATION_ERROR
AUTHENTICATION_REQUIRED
PERMISSION_DENIED
```

## 版本管理

### URL 版本
```
/api/v1/tasks
/api/v2/tasks
```

### 版本策略
- 兼容性变更：不升版本
  - 添加可选字段
  - 添加新端点
- 破坏性变更：升级版本
  - 删除字段
  - 修改字段类型
  - 修改端点行为

### 废弃流程
```
1. 标记废弃（响应头添加 Deprecation）
2. 维护旧版本至少 2 个发布周期
3. 移除旧版本
```

## 批量操作

### 批量创建
```
POST /tasks/batch
{
    "items": [
        { "name": "任务1" },
        { "name": "任务2" }
    ]
}
```

### 批量更新
```
PATCH /tasks/batch
{
    "items": [
        { "id": "1", "status": "done" },
        { "id": "2", "status": "done" }
    ]
}
```

### 批量删除
```
DELETE /tasks/batch?ids=1,2,3
```

## 安全规范

### 认证
```
Authorization: Bearer <token>
```

### 敏感数据
```python
# 响应中不暴露敏感字段
class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    # 不包含 password, tokens 等
```

### 输入验证
```python
class TaskCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    project_id: UUID4
    
    @validator('name')
    def sanitize_name(cls, v):
        return html.escape(v.strip())
```

## 反模式

| 反模式 | 示例 | 正确做法 |
|--------|------|----------|
| 动词 URL | `/getUsers`, `/createTask` | `/users`, `POST /tasks` |
| 深层嵌套 | `/a/{id}/b/{id}/c/{id}` | 最多 2 层 |
| 200 返回错误 | `{ "success": false }` | 使用正确的状态码 |
| 响应不一致 | 有时返回数组有时返回对象 | 列表始终返回 `{ data: [] }` |
| 参数在 body 中 | `POST /search { "id": 1 }` | `GET /resources/1` |
