# ADR-0005: Salvage 长任务采用 Pull 架构 + 多态进度契约

- 日期: 2026-05-21
- 状态: Accepted
- 决策人: 阿皓
- 影响范围: `salvage_service` 全部长任务（scan / archive / scavenge）

## Context

ForgeSalvage 当前有三类长任务，都需要给用户实时进度反馈：

| Lane | 单次耗时 | "100%" 的语义 |
|---|---|---|
| `scan`（雷达扫描，原文案，路由保留） | 秒~分钟 | 已 walk 项目 / 计划项目 |
| `archive`（归档） | 分钟~小时 | 已复制字节 / 项目总字节 |
| `scavenge`（清扫） | 秒~分钟 | 已扫描文件 / 总文件数 |

现状暴露三个问题：

1. **进度黑盒**：前端按钮只有 `扫描中... → 完成` 两态，背后 walk + measure + upsert + audit 的过程对用户完全不可见。
2. **任务并发裸奔**：`Indexer.RunOnce` 没有任何锁，手动点 5 次"立即重扫" → 5 个 goroutine 同时跑；自动 RunLoop 与手动触发可能冲突。
3. **挂起无法识别**：若 Indexer goroutine panic 或卡在某个 IO，前端永远显示"扫描中"，无任何机制识别"任务已死"。

社区常见两种方案：

- **方案 P（Push / SSE 推流）**：后端每发生一个事件就 SSE emit，前端订阅频道实时渲染。当前 `HostMetricsBanner` 已采用此模式，基础设施齐备。
- **方案 D（Pull / DB 轮询）**：后端把任务状态写进 DB，前端按固定频率轮询单行。

两者本质区别：

| 维度 | Push (SSE) | Pull (DB) |
|---|---|---|
| 数据形态 | **独立采样流**（CPU/内存等过期即弃） | **单一资源可变状态**（一个 job 0% → 100%） |
| 真理来源 | 后端 emit 顺序 | DB 行 |
| 判活 | ❌ 断连 ≠ 任务死亡，连接在 ≠ 任务活着 | ✅ `now() - updated_at > 阈值` = 挂起 |
| 跨页签 | 各开各的连接，状态可能漂移 | 全部读同一行，天然一致 |
| 刷新 / F5 抗性 | 重连 + 补发逻辑复杂 | 重新 fetch 即可 |
| 后端 bug 容错 | 漏发/重发直接影响 UI | UI 只看终态，与 emit 顺序无关 |
| 实现复杂度 | 需要 hub / channel / 重连 | 一个 endpoint + setInterval |

**关键洞察**：主机监控是 stream（每秒一个新样本），任务进度是 resource（一个对象的状态变化），它们是**两类问题**，不应该用同一种机制。

## Decision

采纳 **方案 D（Pull 架构）** 作为 Salvage 长任务进度的传输机制，并配套引入 **多态进度契约（Polymorphic Progress Contract）** 抽象三个 lane 的量化差异。

### 核心理念

1. **CQRS-lite + Pull Architecture**
   - DB 是 Single Source of Truth
   - 前后端**只通过 schema 契约**通信，后端 emit bug 不会污染前端 UI
   - "假实时" = 1s 延迟，对人类 UI 完全够用，**下限远高于 SSE**

2. **Polymorphic Progress Contract**
   - 三个 lane "100%" 的物理含义不同，但**进度的形状**是通用的：`(percent, current, message, units_done, units_total, unit_label, updated_at, state)`
   - 后端按 lane 各算各的分子分母，**前端只渲染契约字段**，不关心怎么算的

3. **判活机制下沉到数据**
   - 不引入心跳表 / Watchdog goroutine 等独立机制
   - 仅靠 `updated_at` 一列 + 节流写入策略 + 阈值判断完成"任务挂起"检测

### 架构边界

| 数据类型 | 通道 | 实例 |
|---|---|---|
| **独立采样流**（高频、瞬态、用完即弃） | SSE | `HostMetricsBanner` 主机 CPU/内存/网络 |
| **资源状态**（可变、需判活、需历史） | DB Pull | scan / archive / scavenge 任务进度 |

SSE 基础设施**保留**用于主机监控；任务进度**全面迁移到 Pull**。

## Consequences

### 正面

- ✅ 前端实现极简：一个 `useJobProgress(lane, projectId?)` hook 覆盖三个 lane
- ✅ 多实例部署天然支持（DB 是共享真理源，无需额外协调）
- ✅ 任务历史**自动持久化**（每次任务一行，天然审计 / 排错 / "上次扫描时间"）
- ✅ DB UNIQUE 部分索引天然解决"并发裸奔"问题（同 lane × 同项目同时只能一个 running）
- ✅ 后端 emit 与前端解耦：换实现 / 改节流策略 / 加新阶段都不影响前端

### 负面

- ⚠️ 1s 平均 0.5s 显示延迟（对进度条 UI 可接受，对实时控制不可接受 → 但我们没有实时控制场景）
- ⚠️ 需写入节流策略（≥500ms 或 ≥1% 增量），否则扫 1000 项目会触发 1000 次 UPDATE
- ⚠️ "判活阈值" 是个魔法值（暂定 10s），需根据真实负载校准
- ⚠️ 现存 `salvage_archive_jobs` 表需要补 7 列进度契约（不破坏，纯加列 migration）

### 中性

- 🔄 SSE 通道 `scan-progress` 不再扩充事件类型；保留主机监控通道
- 🔄 `salvage_project_locks` 表保留用于业务级 lane 互斥（archive ↔ scavenge），不与 job 级单例锁混用

## Alternatives Considered

### Alt 1: 维持 SSE，加重连 + 历史补发
**拒绝**：补发逻辑复杂度堪比重写一个轻量 DB 缓存，性价比极低；判活仍需额外机制。

### Alt 2: 每秒推一个完整 snapshot（"假 Pull"）
**拒绝**：网络流量与 DB Pull 等同，但失去"真理来源单一"的优势。

### Alt 3: 三张独立 job 表 + 各自 progress 列
**部分采纳**：现阶段保留独立表（archive / scan / scavenge 各一张），只统一**列契约**；下一版本再考虑合并成 `salvage_jobs` 单基表。

## Implementation Plan

详见 `server/salvage_service/docs/specs/job-progress-plan.md`。
