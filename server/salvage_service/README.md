# salvage_service ⚓

> Project Salvage 微服务 — NAS 项目打捞：项目雷达（活动项目索引/构成分析）+ 整理（目录扫描/清扫/迁移）+ 归档 + 统一任务体系。
> 与 `forge_server` (FastAPI) / `wecom_service` (FastAPI) 平级，独立部署。

## 选型

- **语言**: Go 1.22+
- **HTTP 框架**: [chi](https://github.com/go-chi/chi)
- **数据库**: PostgreSQL（`migrations/` 由 golang-migrate 启动时自动 apply）
- **NAS 接入**: TrueNAS WebSocket API（`internal/truenas`，构成扫描 / 磁盘指标）
- **日志**: 标准库 `log/slog`
- **SSE**: `internal/events` Hub + `/sse/*` 推流
- **端口**: `9870`（默认，`SALVAGE_PORT` 覆盖）

## 前端三面板（ADR-0016）

| 面板 | 路由 | 职责 |
|------|------|------|
| 项目面板 | `/salvage` | NAS 监控 + 活动项目（快速/深度扫描、判活、排除、归档、回收站删除） |
| 整理面板 | `/salvage/dir-scan` | 归档盘目录扫描 + 清扫（规则/批量/删项目）+ 扫描对齐 + 迁移 |
| 任务面板 | `/salvage/activity` | 统一 `salvage_jobs` 单源：溯源 + 暂停/恢复/取消 |

## 核心架构

- **统一 Job 体系**: 所有 lane（scan / archive / scavenge / composition）共用 `salvage_jobs` 表，`state(8态) × phase` 正交轴（ADR-0016）；心跳判活 + sweep 收尸在 `internal/scanjob` / main.go sweepLoop
- **三种扫描**:
  - 快速扫描（indexer）: 盘符级列项目，WalkDir 递归量体积，单项目预算超时 → 保留旧 size、标 `size_complete=false`
  - 构成扫描（composition，浅/深）: TrueNAS listdir 并发遍历，产出文件类型分布 / Top 子目录 / 目录树；安全阀（预算/RPC/深度）触发 → 结果标 partial，残值不覆盖旧精确值（GREATEST 保护），`size_stop_reason` 记录截断原因
  - 目录扫描（dirscan）: 整理面板对任意目录的浅/结构扫描
- **扫描预算**: `salvage_settings.scan_budgets`（migration 0025）动态下发，改设置即时生效；默认值唯一定义在 `internal/domain/config_roots.go`
- **运行时配置**: `salvage_settings` 通用 KV 表（状态阈值 / 归档保留 / 扫描预算等），设置页直接读写

## 环境变量

完整清单与默认值见 `internal/config/config.go`（唯一来源）。常用：

| 变量 | 说明 |
|------|------|
| `SALVAGE_PORT` | HTTP 监听端口（默认 9870） |
| `SALVAGE_DATABASE_URL` | PostgreSQL 连接串 |
| `SALVAGE_ACTIVE_ROOTS` | 项目索引根（env 兜底；正式来源是 `salvage_active_roots` 表） |
| `SALVAGE_CORS_ORIGINS` | 允许的 CORS Origin，逗号分隔 |
| `SALVAGE_NAS_PATH_MAP` | SMB → NAS 路径映射（构成扫描用） |
| `SALVAGE_COMPOSITION_CONCURRENCY` | listdir 并发度 |
| `SALVAGE_INDEXER_SCAN_BUDGET_SEC` | 快速扫描整轮预算（与 `SALVAGE_SCAN_LOCK_TTL_SEC` 有校验耦合，故留 env） |
| `PROJECT_TRUENAS_WS_URL` / `PROJECT_TRUENAS_KEY` | TrueNAS 接入（未配置时构成扫描端点 503） |

## 启动

```bash
cd server/salvage_service
go build -o salvage ./cmd/salvage
./salvage
```

健康检查:

```bash
curl http://localhost:9870/api/v1/health
# => {"status":"ok","service":"salvage_service"}
```

## API 路由前缀

| 命名空间 | 前缀 |
|----------|------|
| 健康 | `/api/v1/health` |
| 项目雷达 | `/api/v1/projects/*` |
| 归档 | `/api/v1/archive/*` |
| 目录扫描/清扫 | `/api/v1/dir-scans/*` |
| 统一任务 | `/api/v1/jobs/*` |
| 配置 | `/api/v1/{active-roots,archive-targets,settings,excluded-names}` |
| SSE 推流 | `/api/v1/sse/*` |

详细契约见 `docs/openapi.yaml` 与 `docs/specs/`。
