# wecom_service 启动流程优化方案

## 文档信息
- **日期**: 2026-04-26
- **涉及组件**: server/wecom_service (main.py, api/v1/health.py)
- **状态**: 已确定（首版落地）+ TODO 后续可继续优化
- **优先级**: 中

---

## 背景

旧版 `lifespan` 在启动期同步 `await` 三个任务后才 `yield`，导致 ASGI 不绑定 21868 端口达 4-15 分钟：

```python
await asyncio.to_thread(manager.check_and_refresh_token)  # 秒级
await asyncio.to_thread(_run_hourly_vacation_sync)        # 分钟级
await asyncio.to_thread(_run_hourly_approval_sync)        # 分钟级
yield
```

期间 health 端点不可访问、Nginx 反代 502，运维无法判断"启动中"还是"挂了"。

## 当前方案（已实现）

**分层 + 可观测**：

| 任务 | 处理方式 | 理由 |
|------|---------|------|
| `token_refresh` | 同步 + `wait_for(timeout=15s)` | 关键路径（其他 API 全依赖），秒级，须保证端口绑定即可用 |
| `vacation_sync` | `asyncio.create_task` 后台 | 分钟级，业务数据非关键路径 |
| `approval_sync` | `asyncio.create_task` 后台 | 同上 |

模块级 `startup_tasks_state` 字典记录每个任务 `pending / running / done / failed / timeout`，由 health 端点 `checks.startup_tasks` 暴露，运维可观测。

### 副作用 & 兜底
- token 刷新外网抖动 >15s → 标记 `timeout`，依赖 scheduler 每小时 cron 兜底
- 后台任务异常 → log + state=failed，不影响存活
- `app.state.startup_bg_task` 持引用避免 task GC 警告

---

## TODO 可继续优化

### 1. liveness / readiness 拆分（K8s 风格）

**现状**：单一 `/health` 端点，healthy 仅看 db + scheduler。

**问题**：进程活着 ≠ 业务就绪。token=timeout 时端口可访问但调用企业微信全 401。

**方案**：
- `/health/live` → 仅检查进程不僵死（uptime + scheduler.running）
- `/health/ready` → token_refresh.done + db.ok，未就绪返回 503
- 网关/负载均衡用 `/health/ready` 决定流量

### 2. token_manager 自身惰性刷新

**现状**：`get_token()` 依赖外部（启动 + scheduler）周期刷新。

**方案**：`get_token()` 内部判断过期/即将过期 → 主动同步刷一次。从根本上消除"启动 token 未就绪"的窗口期，启动同步 token 那段甚至可以删掉。

**风险**：首请求耗时增加（一次外网调用）；需要锁防并发刷新雪崩。

### 3. timeout 配置化

**现状**：`STARTUP_TOKEN_REFRESH_TIMEOUT_SECONDS = 15.0` 硬编码常量。

**方案**：移到 `core/config.py` 的 `Settings`，`.env` 可调；不同环境（开发/生产/外网弱网）需要不同值。

### 4. 后台任务可重试

**现状**：`_run_background_initial_syncs` 单次失败即标 failed，要等下个小时 cron。

**方案**：失败后指数退避重试 N 次（如 3 次，30s/2min/5min），减少业务空窗。

### 5. 启动任务状态持久化（跨重启）

**现状**：`startup_tasks_state` 进程内内存，重启即丢。

**方案**：写入 Redis 或 db `startup_audit` 表，便于事后回溯"上次启动时 token 是否成功刷新"。

**前提**：仅在确实需要事后审计时再做，不要为做而做。

### 6. health 端点加 build/version 信息

**方案**：返回字段加 `version`（来自 `app.version`）+ `git_sha`（构建时注入），便于排查"线上跑的是哪个版本"。

### 7. 端口绑定即触发健康探活（部署侧）

**配套** `deploy/pusher/cli/push.py`：

```
push backend → wait until /health/ready returns 200 (timeout 60s)
             → 如果 503 / 超时 → 自动 rollback
```

目前 push 流程不验证启动是否成功，业务故障要靠人工监控发现。

### 7a. NSSM stop/start 竞态修复

**实测问题**（2026-04-26 push backend）：

`stop_services` 发出 `nssm stop` 后立即返回，但服务可能仍在 `STOP_PENDING`；
随后 `start_services` 发 `nssm start` → NSSM 报错 "服务的实例已在运行中"，启动失败。
最终结果：service 卡在 STOPPED，需要人工再 `nssm start` 一次。

**方案**：`remote_deploy.stop_services` 增加等待循环：

```python
# 伪码
for _ in range(STOP_WAIT_MAX_RETRIES):  # e.g. 10
    status = ssh.exec(f"nssm status {svc}").stdout
    if "STOPPED" in status:
        break
    time.sleep(1)
else:
    logger.warning(f"{svc} 在 {STOP_WAIT_MAX_RETRIES}s 后仍未 STOPPED，继续但可能竞态")
```

**优先级**：高，是直接踩到的坑；与第 7 点（健康探活）一起做最划算。

### 8. lifespan 失败的整体降级语义

**现状**：lifespan 中任何 exception 都让 FastAPI 启动失败（除非自己捕获）。

**方案**：明确"什么错该让启动失败 vs 什么错该启动后再修复"：
- db 连不上 → 启动失败（核心依赖）
- token 刷新失败 → 启动成功，但 readiness=false
- 业务后台任务失败 → 启动成功，仅 health 端点报告

当前已经走在这个方向，但语义没有显式文档化。

---

## 验证方式

1. 启动后立即 `curl http://localhost:21868/api/v1/health/`，应在 <20s 内返回，不再卡住分钟级
2. 返回 `checks.startup_tasks.tasks.token_refresh.status == "done"` 表示关键路径就绪
3. `vacation_sync`/`approval_sync` 启动初期 `running`，几分钟后 `done`

## 相关文件
- `server/wecom_service/main.py` - lifespan 与 startup_tasks_state
- `server/wecom_service/api/v1/health.py` - health 端点观测启动状态
