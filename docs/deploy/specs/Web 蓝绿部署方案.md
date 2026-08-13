# Web 蓝绿部署方案

## 文档信息

- **日期**: 2026-04-26
- **涉及组件**: deploy/pusher, deploy/docker-compose.yml, deploy/nginx, server/forge_server, server/wecom_service
- **状态**: 已确定
- **优先级**: 高

## 1. 背景与目标

forge_web 远端为单台 Windows Server，承载方式混合：
- 业务进程（forge_server / wecom_service）通过 NSSM 在宿主机跑（直连数据库容器）
- 基础设施（postgres / redis / nginx）通过 docker compose 跑

旧推送方案 `rename C:\forge_web → backup_<ts>` 在 Windows 下被反复证明脆弱：

| 锁来源 | 触发 |
|---|---|
| docker bind mount | 容器持有 `forge_web/deploy/nginx/*` 的 inode 句柄 |
| NSSM 服务 cwd | 进程持有 `forge_web/server` |
| RDP 会话 cmd 窗口 | 任意 cwd 在 forge_web 内 |
| Defender 实时扫描 | 瞬时占用任意子文件 |

只要任一环节持有，整个 `forge_web` 就 rename 不了，部署即崩。

**目标**:
- 部署过程零文件锁敏感性（不依赖任何进程"配合释放"）
- 秒级回滚能力
- 支持按领域增量发布（前端 / 后端 / 部署配置）
- 失败可回滚不污染已有版本

## 2. 核心方案：不可变 Release + Junction 切换

### 2.1 关键事实

```
C:\forge_releases\
├── 20260424-0930\        ← v1（旧）
├── 20260426-1612\        ← v2（旧）
├── 20260427-0815\        ← v3（current）
└── .metadata.json        ← 记录 current/previous/history

C:\forge_web → junction → C:\forge_releases\20260427-0815
                            ↑
                         软链；docker / nginx / NSSM 都通过此路径访问
```

**部署 = 解压新版本到 `C:\forge_releases\<新ts>` + 切换 junction 指向**。`forge_web` 自身永远是软链，从不被 rename，所以永远不会被文件锁。

### 2.2 为什么 junction 不会被锁

junction 删/建是修改 C 盘根目录的"目录条目"（directory entry），完全不需要触碰目标内容。无论 docker 锁着多少子文件，切换都秒过。

### 2.3 关键工程坑：删 junction 必须用 .NET API

PowerShell 的 `Remove-Item -LiteralPath <junction> -Force` 有致命行为：会**顺着 junction 进去递归操作目标内容**，遇到任何被锁文件就死等（开发期间踩过两次，每次卡 20 分钟以上）。

正解：

```powershell
[System.IO.Directory]::Delete($path, $false)
```

`.NET API` 第二参数 `$false` 明确"非递归"，对 junction 即"只删软链"，从不进去碰目标。`cmd /c rmdir <junction>` 也行（cmd 默认对 junction 非递归），但跨引号嵌套时易翻车，最稳还是 .NET API。建 junction 用 `cmd /c mklink /J`（不需管理员权限）。

实现位置：[`deploy/pusher/steps/release_manager.py`](../../deploy/pusher/steps/release_manager.py) 的 `switch_junction()`。

### 2.4 Metadata 真相唯一性

| 真相源 | 用途 |
|---|---|
| `(Get-Item C:\forge_web).Target` | **当前线上版本（最权威）** |
| `C:\forge_releases\.metadata.json` | history + 回滚目标（辅助） |

junction 与 metadata 不一致时永远以 junction 为准（因为线上跑的是它指向的目录，metadata 只是日志）。push 脚本每次部署完都会同步 metadata 到 junction 状态。

### 2.5 数据/日志与 Release 必须分离

蓝绿铁律：**可变运行时状态不能放在 release 目录里**。

| 路径 | 性质 | 蓝绿切换时 |
|---|---|---|
| `C:\forge_releases\<ts>\` | 不可变发布产物 | 每版本独立目录 |
| `C:\forge_web\` | junction 软链 | 切换指向 |
| `C:\forge_data\logs\` | 跨版本持久日志 | 不动 |
| docker volume `dcp_pipeline_*` | 数据库/缓存数据 | 不动 |

如果日志/数据放在 release 内，每次切换日志就"消失"或被 cleanup 删除，切版本即丢历史。

## 3. PushMode：模式化推送

按改动领域决定打包内容与重启范围，避免"动一点全量推"。

| Mode | 包含 | 停 NSSM | recreate nginx | compose down+up | 典型场景 |
|---|---|:-:|:-:|:-:|---|
| `frontend` | client/dist | ❌ | ✅ | ❌ | 前端代码改动 |
| `backend` | server/ | ✅ | ❌ | ❌ | 后端代码 / requirements 改动 |
| `deploy` | deploy/ (compose + nginx) | ❌ | ❌ | ✅ | docker yml / nginx 配置改动 |
| `fullstack` | frontend + backend | ✅ | ✅ | ❌ | 业务联调 |
| `all` | 三者全部 | ✅ | ❌ | ✅ | 大版本 / 初次部署 |

行为表中心化在 [`config.py:MODE_BEHAVIORS`](../../deploy/pusher/config.py)；新增 mode 只需扩展该字典 + `PushMode` 枚举。

### 为什么 frontend 模式只 recreate nginx 不动 NSSM

- 前端纯静态文件，nginx 直接读挂载内容，业务进程感知不到
- 但 junction 切换后 nginx 容器的 bind mount 实际指向旧 release（容器创建时绑定的绝对路径），需要 recreate 让 mount 重定向到新 release

### 为什么 deploy 模式必须 compose down+up

- `docker-compose.yml` 改了之后 `restart` / 普通 `up` 都不会读新 yml（已存在的容器配置已固化）
- 必须 `down`（销毁容器）+ `up`（按新 yml 重建）

## 4. 部署主流程

```
1. 本地 npm run build (含 frontend 时)
2. tar 打包 (按 mode include_groups 选)
3. SFTP 上传到 C:/forge_web_staging/
4. 远端 mkdir C:/forge_releases/<新ts>/ + tar 解压
5. 远端 pip install (含 backend 时)
6. compose down (含 deploy 时)
7. NSSM stop (含 backend 时)
8. 切 junction → 新 release ← 核心原子动作
9. compose up / recreate nginx (按 mode)
10. NSSM start (含 backend 时)
11. 写 metadata.json (current=新ts, previous=老ts)
12. cleanup 超过 keep_count 的旧版本
```

任一步骤失败自动触发就地回滚（切 junction 回 previous + recreate 容器 + 重启 NSSM + 删失败 release）。失败回滚见 `steps/rollback.py`。

## 5. NSSM 服务运行模型

### 5.1 服务规格

| 服务 | 端口 | 启动命令 |
|---|---|---|
| `forge_server` | 8000 | `python -m uvicorn forge_server.main:app --host 0.0.0.0 --port 8000` |
| `forge_wecom_service` | 21868 | `python -m uvicorn wecom_service.main:app --host 0.0.0.0 --port 21868` |

公共参数：

- `AppDirectory = C:\forge_web\server`（junction 路径，蓝绿透明）
- `ObjectName = .\Administrator + 密码`（密码进 LSA 加密存储）
- `Start = SERVICE_AUTO_START`
- `AppExit Default Restart`
- `AppRotateFiles 1, AppRotateBytes 10MB`
- 日志：`C:\forge_data\logs\server\<service>\{out,err}.log`

### 5.2 为什么用 Administrator 账户而不是 LocalSystem

远端 Python 装在 `C:\Users\Administrator\AppData\Local\Programs\Python\Python313\`（per-user 路径），LocalSystem 账户**没有访问该路径的权限**。备选方案：

| 方案 | 优劣 |
|---|---|
| Administrator 账户跑（当前选择） | 立即可用；密码改了要同步更新服务 |
| 重装 Python 到 `C:\Python313\` 全局 | 最干净；要重装 + 重 pip install |
| Python copy 到全局路径 | hack 味重，pip 路径乱，不推荐 |

### 5.3 NSSM 蓝绿透明性

NSSM 注册时 `AppDirectory` 用 junction 路径 `C:\forge_web\server`，部署切换 junction 后服务 `nssm restart` 即加载新版本代码。**NSSM 全程不知情，无需重新注册**。

## 6. nginx 路由约定

```nginx
server {
    listen 80;
    server_name forge.example.com;
    root /usr/share/nginx/html/forge;          # bind mount → C:\forge_web\client\dist

    # 静态资源长缓存
    location ~* \.(js|css|woff2?|...)$  { expires 30d; ... }

    # API 反代（含 WebSocket 升级）
    location /api/                  { proxy_pass http://host.docker.internal:8000; }
    location /wecom-service-api/    { rewrite ^/wecom-service-api/(.*)$ /api/v1/$1 break;
                                       proxy_pass http://host.docker.internal:21868; }

    # 双 SPA 入口
    location /dcc                   { try_files $uri $uri/ /dcc.html; }
    location /                      { try_files $uri $uri/ /index.html; }
}
```

`host.docker.internal` 由 `extra_hosts: ["host.docker.internal:host-gateway"]` 注入，让容器能访问宿主机端口。

## 7. 关键决策与权衡记录

### 7.1 为什么前端不打 docker 镜像

- 前端是纯静态产物，nginx 容器 + bind mount 是行业标准
- 打镜像每次部署要 build / push / pull，不如直接 SFTP dist 快
- 蓝绿切换时镜像 tag 切换 vs junction 切换效率相当，但 junction 不需要镜像仓库

### 7.2 为什么后端不打 docker 镜像

- 后端要直连 docker postgres，跨容器网络配置增加复杂度
- 业务依赖（uvicorn / fastapi 等）在 Windows host 上原生跑稳定
- NSSM 提供异常自动重启 + 日志重定向 + 开机自启，等价于容器编排
- 演进方向（远期）：等多机扩展时再容器化

### 7.3 为什么 wecom 不放 docker compose

`docker-compose.yml` 早期写过 `pipeline-wecom: build: ...` 但 Dockerfile 从未存在，容器从未起过。决策：wecom 跟 forge 一样走 NSSM，统一服务模型。

### 7.4 为什么 release cleanup 永远跳过 current/previous

- `current` = 线上正在用的，删了立即崩
- `previous` = 一键回滚的目标，删了失去回滚能力
- 哪怕 `keep_count` 设得再小，这两个永远保留

`cleanup_releases.py` 强制 `keep ≥ 2` 也是同样动机。

## 8. 已知遗留问题

### 8.1 wecom_service lifespan 阻塞 HTTP 端口

`wecom_service/main.py` 的 startup hook 同步执行了一组"立即同步"任务（假期 / 审批 / 通讯录），阻塞 startup 几分钟，期间 HTTP 端口 21868 不监听（ASGI 协议规定 startup 完成才 bind）。

修复方向：

```python
@asynccontextmanager
async def lifespan(app):
    scheduler.start()
    asyncio.create_task(_run_initial_syncs())   # 不 await，扔到后台
    yield
    scheduler.shutdown()
```

让 startup 立即完成 → 端口立即可用 → 后台 task 异步跑同步。

### 8.2 部署后无健康检查

push 流程末尾写 metadata + cleanup 后即视为成功。**未做 HTTP 探活验证**。如果 nginx 配置错误或后端启动失败，要等用户访问时才暴露。

修复方向：push 末尾自动 curl `/api/health` 与 `/`，连续失败则触发回滚。

### 8.3 alembic 迁移与 release 切换的协调

当前 `run_backend_tasks` 在解压新 release 后、切 junction 前执行迁移。如果迁移失败仅降级为告警（不阻塞部署），可能造成"代码新、库 schema 旧"的不一致。

修复方向：迁移失败时阻塞部署，或引入"前向兼容迁移"约定（先扩展不破坏，后清理）。

## 9. 演进路线（从轻到重）

| 阶段 | 改动 | 收益 |
|---|---|---|
| **当前** | 单机 NSSM + docker compose + junction 蓝绿 | 部署稳定可回滚 |
| **P1** | 业务进程容器化 | 删 NSSM 这层；环境一致性 |
| **P2** | CI/CD 自动化（GitHub Actions） | 替代手动 push |
| **P3** | 多机部署 + 镜像仓库 | 横向扩展 |
| **P4** | K8s + Helm | 大型服务化 |

## 10. 引用

- 实现：`deploy/pusher/`
- 操作手册：[`docs/deploy/Web 部署运维指南.md`](../Web%20部署运维指南.md)
- AFFiNE 共栈部署：[`docs/deploy/specs/affine 部署方案.md`](./affine%20部署方案.md)（如存在）
