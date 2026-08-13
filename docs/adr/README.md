# ADR — Architecture Decision Records

记录"我们当时为什么这么决定"的不可变历史档案。

## 这是什么

ADR (Architecture Decision Records) 是一种轻量级文档形式，每份文档记录一次具有架构影响的技术决策。

- **不可变**：一旦 Accepted，正文不再修改；如要推翻，新开一份 ADR 并将旧的状态改为 `Superseded by ADR-XXXX`
- **小而专一**：一份 ADR 只讲一个决策
- **保留来路**：必须写清"放弃了哪些备选方案"以及"为什么放弃"

## 与 `docs/frontend/architecture/`、`docs/backend/architecture/` 的分工

| 维度 | ADR | architecture/ |
|---|---|---|
| 时态 | 决策的那一刻 | 当前的样子 |
| 可变性 | 不可变（除非 supersede） | 随代码持续更新 |
| 答的问题 | "为什么是这样" | "现在是怎样、怎么用" |
| 阅读场景 | 改动现状前查询 | 上手 / 扩展 / 排查 |

## 编号规则

四位数字编号，从 `0001` 开始，全局唯一不复用。
被 supersede 的编号不能回收。

## 模板

每份 ADR 必须包含以下章节：

```markdown
# ADR-XXXX: <简短标题>

- 日期: YYYY-MM-DD
- 状态: Proposed | Accepted | Superseded by ADR-YYYY | Deprecated
- 决策人: <名字>

## Context（背景）
触发这个决策的现实问题。不解释为什么要做这件事，做不下去会怎样。

## Decision（决定）
最终选择了什么方案。一句话能讲清的最好。

## Consequences（后果）
- 正面：解决了什么
- 负面：引入了什么新成本 / 新约束
- 中性：需要后续配套的事

## Alternatives considered（备选方案）
列出考虑过的其他方案以及放弃理由。每个方案至少一行。
```

## 索引

| 编号 | 标题 | 状态 | 日期 |
|---|---|---|---|
| [0001](0001-undo-mutation-queue.md) | Undo 系统采用 Mutation Queue | Accepted | 2026-05-20 |
| [0002](0002-api-evolution-roadmap.md) | API 演进路线（治理 read-after-write 全量拉与 N 跳更新） | Accepted | 2026-05-20 |
| [0003](0003-optimistic-undo-with-write-queue.md) | 撤销改为乐观本地补丁 + per-task 写入串行 | Accepted | 2026-05-20 |
| [0004](0004-timeline-drag-perf-strategy.md) | Timeline 拖动性能优化策略 | Accepted | 2026-05-20 |
| [0005](0005-salvage-job-pull-architecture.md) | Salvage 长任务采用 Pull 架构 + 多态进度契约 | Accepted | 2026-05-21 |
| [0006](0006-page-level-rbac-render-gating.md) | 页面级 RBAC 采用"路由公开 + 渲染门控"模型 | Accepted | 2026-05-25 |
| [0007](0007-remove-effective-days-overlap-dedup-in-cost.md) | 成本计算去除有效工时重叠去重，改用原始排期天数 | Accepted | 2026-06-03 |
| [0008](0008-task-creation-mechanism-strategy-and-time-binding.md) | 任务创建收敛为机制/策略分层，时间定性为任务子实体 | Accepted | 2026-06-06 |
| [0009](0009-timeline-layout-on-worktimelink-and-multi-span-projection.md) | 时间线布局下沉到 WorkTimeLink，多段经投影层渲染 | Accepted | 2026-06-08 |
| [0010](0010-write-then-local-update-with-manual-refresh.md) | 刷新策略采用「写后本地即时更新 + 手动刷新兜底」，DB 异步推送押后 | Accepted | 2026-06-08 |
| [0011](0011-timeline-pool-render-determinism-and-explicit-tidy.md) | 时间线泳池渲染确定性与显式整理 | Proposed | 2026-06-09 |
| [0012](0012-span-level-executor-on-worktimelink.md) | 段级执行人下沉到 WorkTimeLink，成本按段执行人计费 | Accepted（实施延后） | 2026-06-11 |
| [0013](0013-three-layer-access-model-project-membership.md) | 三层访问模型：页面门 × 项目圈人 × 窗口聚合 | Accepted（分步实施） | 2026-06-11 |
| [0014](0014-time-granularity-slot-system.md) | 时间颗粒度槽位制：半天槽位为唯一原子，时刻降级为存储暗号 | Accepted | 2026-06-12 |
| [0015](0015-openassetio-reuse-design-not-runtime.md) | DCC 资产桥复用 OpenAssetIO「设计标准」而非「运行时库」 | Accepted | 2026-06-22 |
