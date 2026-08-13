# Server 架构说明

## 目录结构设计

为了支持 Forge 系列工具 (Flow, Asset, PipelineWeb, DCC Tools) 的扩展，我们将后端架构进行了模块化重构。核心理念是 **分离“业务逻辑”与“接入方式”**。

```text
server/forge_server/
├── apps/               # [接入层] 负责对外通信与服务启动
│   ├── web/            # Web API 服务 (FastAPI) - 供网页前端调用
│   ├── dcc/            # DCC Socket 服务 - 供 Maya/Nuke/Houdini 插件调用
│   └── worker/         # 异步任务 Worker - 处理耗时任务
│
├── domains/            # [领域层] 纯业务逻辑核心 (不依赖具体通信协议)
│   ├── flow/           # Forge Flow 核心逻辑 (节点图计算、校验)
│   ├── asset/          # (规划中) 资产管理逻辑
│   ├── pipeline/       # (规划中) 流程配置逻辑
│   └── ai/             # AI 辅助模块 (LLM 调用等)
│
├── core/               # [基础层] 全局共享的基础设施
│   ├── config.py       # 全局配置 (Pydantic)
│   ├── database.py     # 数据库连接 (SQLAlchemy/SQLModel)
│   └── logging.py      # 日志封装
│
└── main.py             # 统一入口 (可按需加载 apps)
```

## 设计优势

1.  **多端复用 (Multi-Head Support)**:

    - `domains/flow` 中的业务逻辑可以同时被 `apps/web` (HTTP 接口) 和 `apps/dcc` (Socket 接口) 调用。避免了逻辑写死在 Web 接口层。

2.  **易于扩展 (Scalability)**:

    - 新增 `forge-asset` 功能时，只需在 `domains/` 下新建 `asset` 目录，互不干扰。

3.  **清晰的依赖关系**:
    - `apps` -> `domains` -> `core`
    - 上层依赖下层，严禁反向依赖。

## 开发规范

- **命名**: 文件夹和文件使用 `snake_case` (小写下划线)，类名使用 `PascalCase` (大驼峰)。
- **路径引用**: 模块间引用请使用绝对路径 `from domains.flow import ...` 或相对路径 `from . import ...`，避免循环引用。

## 实用脚本

### 导出项目价钱验算 Excel

只读查询数据库，导出项目制作/外包/额外业务总账，以及人员重叠时间线明细。

```bash
cd server
pip install -r requirements.txt
python scripts/export_project_cost_report.py 00e1efb4-57e4-4b4b-a5a1-0049c3ba5f4d
```

可选参数：

```bash
python scripts/export_project_cost_report.py <project_id> \
  --generated-on 2026-04-29 \
  --output runtime/reports/custom_report.xlsx
```

默认输出目录：

```text
server/runtime/reports/
```

---

## 数据库连接池

项目存在 **三个独立 engine**，全部已启用健康检查策略，**新增 engine 必须遵循同一规范**：

| Engine | 所在文件 | 用途 |
|---|---|---|
| `engine` (业务库) | `forge_server/core/database.py` | Forge API 主业务读写 |
| `engine` (业务库) | `wecom_service/core/database.py` | 企微服务业务读写（与上共用同一 PG 实例） |
| `log_engine` (日志库) | `forge_core/log_db.py` | 任务运行日志 `WeComSyncTaskLog` / `WeComSyncTaskItem` 等 |

### 必备参数

| 参数 | 作用 | 默认 |
|---|---|---|
| `pool_pre_ping=True` | 取连接前 `SELECT 1` 探活，死连接立即丢弃重建 | 固定开启 |
| `pool_recycle` | 主动回收超时连接（秒），需短于中间件空闲阈值 | `DB_POOL_RECYCLE_SEC=1800` |
| `pool_size` | 池内常驻连接数 | 业务 5 / 日志 3 |
| `max_overflow` | 峰值突破上限 | 业务 10 / 日志 5 |

### 为什么必须开

定时任务（审批同步 1h、假期同步 1h、凌晨补偿等）**间隔远大于连接空闲容忍期**。PG / PgBouncer / 防火墙会单方面关闭空闲 TCP，但 SQLAlchemy 池不感知，复用死连接即抛：

```
psycopg2.OperationalError: server closed the connection unexpectedly
```

开启 `pool_pre_ping` 后每次取连接多一个极轻量 `SELECT 1`，代价可忽略，彻底消除此类"僵尸连接"故障。

### 新增 engine 的模板

```python
import os
from sqlmodel import create_engine

engine = create_engine(
    DATABASE_URL,
    echo=False,
    pool_pre_ping=True,
    pool_recycle=int(os.getenv("DB_POOL_RECYCLE_SEC", "1800")),
    pool_size=int(os.getenv("DB_POOL_SIZE", "5")),
    max_overflow=int(os.getenv("DB_POOL_MAX_OVERFLOW", "10")),
)
```

> ⚠️ 改动 `DB_POOL_*` 环境变量后**必须重启服务**，engine 在进程启动时已固化。

> 📖 完整故障复盘、阈值选取依据与排查链路：
> [`docs/server/bugfix/数据库连接池空闲断连问题.md`](../docs/server/bugfix/数据库连接池空闲断连问题.md)
