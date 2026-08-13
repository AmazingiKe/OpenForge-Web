# Kidoo 模块

## 作用

Kidoo 模块负责对接 **ktrk_kidoo** 旧数据库（Kidoo 管线系统），提供**只读**查询能力，供 Forge-Flow 进行数据联动、迁移或对比。

- **数据源**：由 `KIDOO_DATABASE_URL` 指定的 Kidoo 旧数据库
- **约束**：仅 `SELECT`，禁止 `INSERT` / `UPDATE` / `DELETE`
- **用途**：读取旧系统项目、任务、镜头、人员、排期等，用于 Forge-Flow 的数据同步或展示

## 配置

在 `server/.env` 中设置：

```ini
KIDOO_DATABASE_URL=postgresql://用户名:密码@主机:端口/数据库名
```

示例：

```ini
KIDOO_DATABASE_URL=postgresql://kidoo_user:change-me@192.0.2.222:5432/ktrk_kidoo
```

未配置时，所有 Kidoo 相关 API 返回 503。

## API 端点

### 项目
| 路径 | 说明 |
|------|------|
| GET /projects | 项目列表 |
| GET /projects/{id} | 单个项目 |
| GET /projects/{id}/detail | 项目详情 |
| GET /projects/{id}/shots | 镜头 |
| GET /projects/{id}/episodes | 集 |
| GET /projects/{id}/sequences | 序列 |
| GET /projects/{id}/assets | 资产 |
| GET /projects/{id}/team | 团队成员 |
| GET /projects/{id}/schedule/process | 流程排期 |
| GET /projects/{id}/schedule/users | 人员排期 |
| GET /projects/{id}/schedule/review | 审片排期 |
| GET /projects/{id}/reviewed | 审片信息 |
| GET /projects/{id}/customer-feedback | 客户反馈 |

### 任务
| 路径 | 说明 |
|------|------|
| GET /tasks | 任务列表 |
| GET /tasks/{id} | 任务详情 |
| GET /tasks/{id}/assignees | 执行人/分配人 |
| GET /tasks/{id}/versions | 版本 |
| GET /tasks/{id}/outsource/upload | 外包上传 |
| GET /tasks/{id}/outsource/download | 外包下载 |
| GET /tasks/{id}/outsource/log | 外包日志 |

### 基础数据
| 路径 | 说明 |
|------|------|
| GET /persons | 人员 |
| GET /processes | 流程定义 |
| GET /entities | 实体 |
| GET /assets | 资产 |
| GET /asset-types | 资产类型 |
| GET /versions | 版本 |
| GET /departments | 部门 |
| GET /person-roles | 角色 |
| GET /project-status | 项目状态 |
| GET /task-status | 任务状态 |
| GET /shot-priority-levels | 镜头优先级等级 |
| GET /shot-priority-types | 镜头优先级类型 |

### 素材库
| 路径 | 说明 |
|------|------|
| GET /lib/assets | 素材资产 |
| GET /lib/folders | 公共文件夹 |
| GET /lib/tags | 标签 |
| GET /lib/asset-types | 素材类型 |

### DCC / 应用 / 外包 / 其他
| 路径 | 说明 |
|------|------|
| GET /dcc | DCC 软件 |
| GET /dcc/config | DCC 配置 |
| GET /apps | 应用 |
| GET /outsource/upload | 外包上传 |
| GET /outsource/download | 外包下载 |
| GET /outsource/log | 外包日志 |
| GET /schedule/review-types | 审片类型 |
| GET /reviewed | 审片信息 |
| GET /custom-publish-types | 自定义发布类型 |
| GET /project-file-tree | 项目文件树 |
| GET /comments | 评论 |
| GET /messages | 消息 |
| GET /customer-feedback | 客户反馈 |
| GET /system-values | 系统配置 |
| GET /news | 新闻 |

## 模块结构

```
kidoo/
├── README.md       # 本说明
├── __init__.py     # 导出
├── database.py     # 只读连接、get_kidoo_session
└── read_service.py # 查询业务逻辑（pandas 批量读取、显式循环）
```

## 实现规范

- **批量读取**：使用 pandas `read_sql` 优化大批量查询
- **减少往返**：`get_task_assignees` 使用 UNION 单次查询；`get_project_detail` 使用 LEFT JOIN 单次查询
- **可维护**：显式 for 循环构建结果，无列表推导式/表达式直接返回

## 与 Forge-Flow 的映射

| ktrk_kidoo | Forge-Flow |
|------------|------------|
| project | projects |
| person | users |
| task | work_units |
| process | work_kind_categories / pipeline_steps |
| shot | work_units（制作类） |

ID 类型不同：ktrk 使用 uuid，Forge-Flow 使用 string，联动时需做映射。

## 相关文档

- [ktrk_kidoo 数据库结构](../../../../docs/database/ktrk-kidoo-database-schema.md)
- [Forge-Flow 数据库结构](../../../../docs/database/database-schema-current.md)
