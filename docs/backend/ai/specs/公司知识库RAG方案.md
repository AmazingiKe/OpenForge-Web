# 公司知识库 RAG 方案

> 面向 ~100 人规模的内部知识库 + AI 问答系统设计。核心诉求：**AFFiNE 一体化承载编辑与展示、MD 作为契约、RAG 提供 Notion-like AI 问答**。

---

## 一、结论先行

- ✅ **AFFiNE 一体化**：编辑、协作、展示、权限全部由 AFFiNE 承载，取代 Docusaurus 方案。
- ✅ **MD 作为契约**：RAG 通过 AFFiNE GraphQL API 导出 MD 作为索引源，AFFiNE Yjs 二进制不直接消费。
- ✅ **AI 独立成服务**：新增 `server/ai_service/`，与 `forge_server` / `wecom_service` 同级部署。
- ✅ **复用现有 PostgreSQL**：启用 `pgvector` 扩展，一张表承载向量检索，不引入 Milvus/Qdrant。

---

## 二、为什么砍掉 Docusaurus

| 维度 | Docusaurus | AFFiNE | 结论 |
|---|---|---|---|
| 编辑体验 | ❌ 需 Git + IDE | ✅ 所见即所得 | AFFiNE 胜 |
| 非技术同事可用 | ❌ 高门槛 | ✅ 零门槛 | AFFiNE 胜 |
| 实时协作 | ❌ | ✅ Yjs CRDT | AFFiNE 胜 |
| 权限控制 | ❌ 静态站无法支持 | ✅ Workspace + 成员 | AFFiNE 胜 |
| 展示 Web UI | ✅ 静态站 | ✅ 内置 Web 客户端 | 平手 |
| 版本历史 | ✅ Git blame | ✅ 内置历史快照 | 平手 |
| 内容类型丰富度 | ❌ 仅 MD | ✅ 文档+白板+DB 视图 | AFFiNE 胜 |

**结论**：AFFiNE 自带完整 Web 客户端，员工直接访问 `https://wiki.公司.com` 即可浏览、编辑、协作，无需再套一层静态展示站。

---

## 三、整体架构

```
┌──────────────────────────────────────────────────────────────┐
│                        编辑 + 展示层                          │
│  ┌─────────────────────────────────────────────────────┐    │
│  │  AFFiNE 自托管（Notion-like 一体化平台）             │    │
│  │  ├─ 编辑：块编辑器 + 白板 + 数据库视图               │    │
│  │  ├─ 展示：Web 客户端直接访问                         │    │
│  │  ├─ 协作：Yjs CRDT 实时多人编辑                      │    │
│  │  └─ 权限：Workspace + 成员角色                       │    │
│  └─────────────────────────────────────────────────────┘    │
│     PG (Yjs Block) + Redis + 对象存储 (MinIO/S3)             │
└──────────────────────────────────────────────────────────────┘
                               │
                               │ GraphQL API 导出 MD（增量）
                               ▼
┌──────────────────────────────────────────────────────────────┐
│                        RAG 索引层                             │
│  ┌─────────────────────────────────────────────────────┐    │
│  │  Ingestion Pipeline                                  │    │
│  │   拉取 → 切片 → Embedding → Upsert                  │    │
│  └─────────────────────────────────────────────────────┘    │
│                       │                                       │
│                       ▼                                       │
│     ┌─────────────────────────────────┐                      │
│     │  pgvector (ai_knowledge 库)     │                      │
│     │  ai_chunks 表 + HNSW 索引       │                      │
│     └─────────────────────────────────┘                      │
└──────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌──────────────────────────────────────────────────────────────┐
│                        AI 问答层                              │
│  ┌─────────────────────────────────────────────────────┐    │
│  │  ai_service (FastAPI, 独立端口)                      │    │
│  │   权限校验 → 向量检索 → Rerank → LLM 流式生成        │    │
│  └─────────────────────────────────────────────────────┘    │
│                       │                                       │
│                       ▼                                       │
│       前端聊天 UI（AFFiNE 浮窗插件 / 独立聊天页）            │
└──────────────────────────────────────────────────────────────┘
```

---

## 四、AFFiNE 部署

### 4.1 自托管配置

| 项目 | 说明 |
|---|---|
| **协议** | AGPL-3.0，开源可自托管 |
| **镜像** | `ghcr.io/toeverything/affine-graphql:stable` |
| **访问端口** | 默认 3010（通过 Nginx 反代到 443） |
| **推荐域名** | `wiki.公司.com` |

### 4.2 依赖组件

| 组件 | 作用 | 部署 |
|---|---|---|
| **PostgreSQL** | 存 Yjs Block、用户、Workspace | 复用现有 PG 实例，新建 `affine` 库 |
| **Redis** | 会话、实时协作状态、缓存 | 新部署或复用 |
| **对象存储** | 图片、附件、大文件 | MinIO 自建 / 阿里云 OSS |

### 4.3 资源规划（100 人规模）

| 组件 | 配置 |
|---|---|
| AFFiNE Server | 2C4G（高峰期 4C8G） |
| PostgreSQL（`affine` 库） | 复用实例，预留 50G SSD |
| Redis | 1C1G |
| 对象存储 | 起步 100G，按增长扩容 |

**一台 4C8G 的机器**通过 Docker Compose 即可跑起所有组件。

### 4.4 必做的运维项

- 🔐 **登录对接**：接公司账号体系（OAuth / LDAP / SSO）
- 💾 **备份策略**：PG 每日全量 + WAL 增量；对象存储每周快照
- 🔄 **版本锁定**：锁定 AFFiNE 镜像版本，不追 `latest`（API 可能变）
- 📊 **监控**：容器健康检查、PG 连接数、Redis 内存

---

## 五、内容边界

AFFiNE 能表达的内容远比 MD 多，但 **RAG 只索引能转 MD 的部分**。

| 内容类型 | AFFiNE 支持 | 可转 MD | RAG 可索引 |
|---|---|---|---|
| 文字 / 标题 / 列表 | ✅ | ✅ | ✅ |
| 代码块 | ✅ | ✅ | ✅ |
| 图片 / 附件 | ✅ | ⚠️ 保留链接 | ⚠️ 链接索引 |
| 表格 | ✅ | ✅ | ✅ |
| **白板 Edgeless** | ✅ | ❌ | ❌ 不索引 |
| **Database 视图** | ✅ | ⚠️ 降级成表格 | ⚠️ 降级索引 |
| **双链 Backlink** | ✅ | ⚠️ 变普通链接 | ✅ 仅索引正文 |

**约定**：
- 📌 **进入知识库的内容必须能转 MD**（标准文档页）
- 🎨 **白板只作协作工具**，不入库（脑暴、流程图、架构草图等）
- 📊 **Database 视图**只作运营工具（如项目看板），不入库

---

## 六、RAG 数据层设计

### 6.1 存储：一张表搞定

```sql
-- 启用 pgvector 扩展（一次性）
CREATE EXTENSION IF NOT EXISTS vector;

-- RAG 核心表：向量切片
CREATE TABLE ai_chunks (
    id            BIGSERIAL PRIMARY KEY,
    source        TEXT        NOT NULL,   -- 'affine'（预留扩展）
    source_id     TEXT        NOT NULL,   -- AFFiNE doc_id
    workspace_id  TEXT        NOT NULL,   -- AFFiNE workspace_id
    chunk_index   INT         NOT NULL,   -- 切片序号
    content       TEXT        NOT NULL,   -- 切片文本
    embedding     vector(1024),           -- bge-m3 维度
    metadata      JSONB       NOT NULL,   -- title/tags/visibility/updated_at 等
    content_hash  TEXT        NOT NULL,   -- 内容哈希，增量去重
    updated_at    TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(source, source_id, chunk_index)
);

-- 向量检索索引（HNSW，pgvector 推荐）
CREATE INDEX idx_ai_chunks_embedding
    ON ai_chunks USING hnsw (embedding vector_cosine_ops);

-- 元数据过滤索引
CREATE INDEX idx_ai_chunks_metadata ON ai_chunks USING gin (metadata);
```

### 6.2 数据库部署策略

**分库不分实例**，复用现有 PostgreSQL：

```
现有 PostgreSQL 实例
├── forge_flow       -- Forge API 业务库（已有）
├── wecom_sync       -- WeComService 库（已有）
├── affine           -- 【新增】AFFiNE 专用库
└── ai_knowledge     -- 【新增】RAG 向量库（ai_chunks）
```

**理由**：
- ✅ 运维统一（一套备份、监控、连接池配置）
- ✅ 逻辑隔离（不同 database，schema 互不污染）
- ❌ 禁止 AFFiNE 与业务表混用同一 database（AFFiNE 会自动迁移 schema）

---

## 七、Ingestion Pipeline（离线切片入库）

### 7.1 内容源抽象

```python
# server/ai_service/ingestion/sources/base.py
class ContentSource(Protocol):
    """内容源统一接口：职责单一、便于未来扩展新数据源"""
    def list_documents(self, since: datetime | None) -> Iterable[Doc]: ...
    def fetch_markdown(self, doc_id: str) -> DocContent: ...
```

**当前实现**：
- `AffineClient`：封装 AFFiNE GraphQL API，支持列文档、导出 MD、查 workspace 成员

**预留扩展**：
- `ConfluenceClient` / `NotionClient` / `FeishuDocClient`（未来按需）

### 7.2 AFFiNE 取数细节

| 动作 | 接口 | 说明 |
|---|---|---|
| 列文档 | GraphQL `workspace { docs { id, title, updatedAt } }` | 按 `updatedAt` 增量 |
| 导出 MD | REST `POST /api/workspaces/{ws}/docs/{doc}/export?format=markdown` | 返回 MD 文本 |
| 查成员 | GraphQL `workspace { members { id, role } }` | 用于 visibility 元数据 |
| 认证 | `Authorization: Bearer <API_TOKEN>` | 管理后台生成 Token |

### 7.3 处理流程

```
  ┌────────────────────────────────────────────────┐
  │ 1. 列出 AFFiNE 所有 workspace 的文档           │
  │    过滤 updatedAt > last_sync                  │
  └────────────────────────────────────────────────┘
                         │
                         ▼
  ┌────────────────────────────────────────────────┐
  │ 2. 导出 MD（GraphQL API）                      │
  └────────────────────────────────────────────────┘
                         │
                         ▼
  ┌────────────────────────────────────────────────┐
  │ 3. 语义切片（按 heading + token 窗口）          │
  │    推荐：500~800 token / chunk, overlap 100    │
  └────────────────────────────────────────────────┘
                         │
                         ▼
  ┌────────────────────────────────────────────────┐
  │ 4. Embedding（bge-m3 本地 / OpenAI 云端）      │
  └────────────────────────────────────────────────┘
                         │
                         ▼
  ┌────────────────────────────────────────────────┐
  │ 5. Upsert 到 ai_chunks（按 content_hash 去重） │
  │    - hash 变化 → UPDATE                        │
  │    - 新 chunk  → INSERT                        │
  │    - 文档缩短 → DELETE 多余 chunk_index        │
  └────────────────────────────────────────────────┘
```

### 7.4 调度策略

| 方案 | 触发方式 | 实时性 | 实现成本 | 推荐阶段 |
|---|---|---|---|---|
| **轮询** | APScheduler / cron，每 10~30 分钟 | 🟡 分钟级 | 🟢 低 | MVP 首选 |
| **Webhook** | AFFiNE 文档变更推送 | 🟢 秒级 | 🟡 中 | 优化期 |
| **Yjs 订阅** | CRDT 流订阅 | 🟢 实时 | 🔴 高 | 不推荐 |

---

## 八、Retrieval & Generation（在线问答）

### 8.1 API 设计

```
POST /ai-service-api/ask
{
  "question": "Forge 的流程审批是怎么设计的？",
  "user_id": "u_123",
  "stream": true
}

→ SSE 流式返回
  data: {"type": "token", "content": "流程审批..."}
  data: {"type": "citation", "source": "affine://workspace/ws_x/doc/abc", "title": "..."}
  data: {"type": "done"}
```

### 8.2 处理管线

```
  用户提问
     │
     ▼
  ┌─────────────────────────────────┐
  │ 1. 权限解析（拿到用户可见 ws）  │
  └─────────────────────────────────┘
     │
     ▼
  ┌─────────────────────────────────┐
  │ 2. Query 改写（可选，HyDE 等）  │
  └─────────────────────────────────┘
     │
     ▼
  ┌─────────────────────────────────┐
  │ 3. 向量检索 Top-K (K=20)         │
  │    WHERE workspace_id IN (...)   │
  │    AND metadata->>'visibility'   │
  │         && user.groups           │
  │    ORDER BY embedding <=> q      │
  └─────────────────────────────────┘
     │
     ▼
  ┌─────────────────────────────────┐
  │ 4. Rerank (bge-reranker-v2-m3)  │
  │    从 20 条精排到 5 条          │
  └─────────────────────────────────┘
     │
     ▼
  ┌─────────────────────────────────┐
  │ 5. Prompt 拼装 + LLM 流式生成   │
  │    Claude / DeepSeek / Qwen     │
  └─────────────────────────────────┘
     │
     ▼
  ┌─────────────────────────────────┐
  │ 6. 引用来源透出（跳回 AFFiNE）  │
  └─────────────────────────────────┘
```

### 8.3 权限控制

- **向量元数据**：每条 chunk 的 `metadata` 存 `workspace_id` 和可见用户组列表
- **检索过滤**：根据当前用户所属 AFFiNE workspace + 公司部门，在 `WHERE` 子句过滤
- **权限来源**：
  - AFFiNE workspace 成员表 → 决定可访问哪些 workspace
  - `forge_server` 组织架构 → 决定部门可见性

---

## 九、技术选型

| 组件 | 选型 | 理由 |
|---|---|---|
| **知识库平台** | AFFiNE | 开源、Notion-like、自带 Web UI、PG 存储 |
| **后端框架** | FastAPI | 与 `forge_server` / `wecom_service` 一致 |
| **向量库** | pgvector | 复用现有 PG 实例，零新组件 |
| **Embedding** | `bge-m3`（本地） | 中文 SOTA，1024 维，支持长文本 |
| **Rerank** | `bge-reranker-v2-m3` | 精排关键环节 |
| **LLM** | Claude / DeepSeek / Qwen | 按预算与合规要求选 |
| **编排** | 自研 | 避免 LangChain 黑盒，200 行可控 |
| **流式协议** | SSE | 前端 fetch 原生支持 |
| **调度** | APScheduler | 与 WeComService 同栈 |

---

## 十、代码结构

```
server/ai_service/
├── main.py                       # FastAPI 启动入口
├── core/
│   ├── config.py                 # Pydantic Settings
│   ├── database.py               # PG 连接（pool_pre_ping）
│   └── logging.py                # loguru + DBSink
├── ingestion/
│   ├── sources/
│   │   ├── base.py               # ContentSource 抽象
│   │   └── affine_client.py      # AFFiNE GraphQL 封装
│   ├── chunker.py                # 语义切片
│   ├── embedder.py               # Embedding 模型封装
│   ├── pipeline.py               # 编排总入口
│   └── scheduler.py              # APScheduler 定时任务
├── retrieval/
│   ├── vector_store.py           # pgvector 查询封装
│   ├── reranker.py               # 精排模型
│   ├── prompt.py                 # Prompt 模板
│   └── rag.py                    # 检索 + 生成总编排
├── api/
│   └── v1/
│       ├── ask.py                # POST /ask (SSE)
│       └── admin.py              # 管理接口（手动触发同步等）
└── tests/
```

**与 `forge_server` 的关系**：
- ✅ 独立服务、独立端口（建议 21869）
- ✅ 共享 PG 实例（不同 database）
- ✅ 通过前端 Vite 代理 `/ai-service-api/` 转发
- ✅ 权限数据通过 `forge_server` 组织模块 API 或共享 `forge_flow` 只读

---

## 十一、前端聊天 UI

### 11.1 方案

| 位置 | 实现 | 优先级 |
|---|---|---|
| **独立聊天页** | `chat.公司.com` 单页应用，调 `/ai-service-api/ask` | P0 |
| **AFFiNE 浮窗插件** | AFFiNE 插件系统成熟后接入，就地问答 | P1 |
| **Forge Web 集成** | 在 Forge Web 内嵌入问答入口 | P1 |

### 11.2 交互原则

- 🔹 **流式输出**：SSE 边生成边展示，避免等待
- 🔹 **引用可点击**：答案下方显示来源链接，点击跳转 AFFiNE 对应文档
- 🔹 **不过度承诺**：明示"基于知识库生成，以文档原文为准"
- 🔹 **权限透明**：检索不到就老实说"无匹配文档"，不瞎编

---

## 十二、实施路线图

| 阶段 | 工作内容 | 预计工期 |
|---|---|---|
| **P0 基建** | AFFiNE 部署 + SSO + PG 分库 + pgvector 扩展 | 2~3 天 |
| **P1 内容迁移** | 导入现有 MD 文档到 AFFiNE、定义 workspace 与权限 | 2~3 天 |
| **P2 Ingestion** | `AffineClient` GraphQL 封装 + 切片 + Embedding + 入库 | 3~4 天 |
| **P3 Retrieval** | 向量检索 + Rerank + LLM 流式生成 | 2~3 天 |
| **P4 前端聊天 UI** | 独立聊天页 + SSE 流式渲染 + 引用跳转 | 2~3 天 |
| **P5 权限 + 调优** | workspace 过滤 + Rerank + Prompt 调优 | 1 周 |
| **合计至可用** | **约 2.5 周** | |

---

## 十三、风险与规避

| 风险 | 影响 | 规避 |
|---|---|---|
| AFFiNE API 版本变更 | Ingestion 崩溃 | `AffineClient` 抽象层；锁定镜像版本；契约测试 |
| 白板/DB 视图无法索引 | 部分内容缺失 | 约定入库内容必须能转 MD；白板仅作协作工具 |
| 向量检索召回不准 | AI 回答质量低 | Rerank + Query 改写 + 切片策略调优 |
| LLM 成本失控 | 预算超支 | 缓存层（Q+A hash）；限流；敏感问题走本地模型 |
| 权限穿透 | 越权看到文档 | 检索层强制按 workspace 过滤；元数据实时同步 |
| PG 向量表膨胀 | 查询变慢 | HNSW 索引调优；定期 VACUUM；必要时分表 |
| AFFiNE 单点故障 | 整个知识库不可用 | PG + 对象存储双备份；Docker Compose 健康检查自愈 |

---

## 十四、与现有系统的关系

| 现有系统 | 关联 |
|---|---|
| `forge_server` | 提供用户/组织架构数据，作为权限源 |
| `wecom_service` | 参考其独立部署模式（同一 PG 实例、独立进程） |
| `forge-docs-site` | 不再作为最终展示层；可作为技术文档的 Git 源，迁入 AFFiNE 后归档 |
| 现有 PostgreSQL | 复用实例，新增 `affine` + `ai_knowledge` 两个 database |

---

## 十五、一句话总结

> **AFFiNE 一体化承载编辑与展示、ai_service 用 pgvector 做 RAG 问答**——MD 作为 AFFiNE 与 AI 之间的契约，100 人规模用现有技术栈 2.5 周落地 MVP，任意层可替换。
