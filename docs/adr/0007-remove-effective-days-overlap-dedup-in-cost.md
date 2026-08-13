# ADR-0007: 成本计算去除有效工时重叠去重，改用原始排期天数

- 日期: 2026-06-03
- 状态: Accepted
- 决策人: 阿皓
- 影响范围: `WorkUnitList.tsx` 成本计算 / 前端 flow 时间线模块

## Context

### 原有行为

成本计算分两层：

1. **后端** `POST /flow/costs/batch-effective-time`  
   按被分配人（assignee）合并所有重叠 TimeSpan，返回每个 work_unit 的 `effective_days`（重叠段只计一次）。

2. **前端** `getTaskCost(task)`  
   优先用 `effectiveDaysByUnitId[task.id]`（去重后天数）× 日费率，  
   若无则回退到 `task.duration`。

**结果**：同一人同一天跨多任务时，那一天只被计费一次，多任务共享同一天的成本。

### 问题

这套"防重复计薪"逻辑导致：

- 同一人多任务重叠时，单任务成本与实际排期天数不符，直觉反差大。
- 举例：4 个任务各自成本 ¥8,995 / ¥3,855 / ¥5,140 / ¥6,425，
  加总应为 ¥24,415，但界面显示 ¥9,412，用户困惑。
- 业务语义：每条任务排期代表一段独立的人力投入，成本应按各自工期单独计算，不应因与其他任务重叠而被摊薄。

### 同期删除：空闲时段功能

同次改动也彻底移除了 flow 时间线的「空闲时段」功能（绿色空闲条 + `getFreeSegments` 算法），该功能使用了相同的"合并重叠区间"逻辑，整体视觉与业务价值低，决定删除。

涉及文件：`utils.ts` / `types.ts` / `calculations.ts` / `Timeline.tsx` / `TimelineHeader.tsx` / `TimelineRow.tsx`

## Decision

**前端 `getTaskCost()` 直接使用 `task.duration`，不再引用 `effectiveDaysByUnitId`。**

```ts
// Before
const effectiveDays = effectiveDaysByUnitId?.[task.id];
const days = (isProductionOrInternal && effectiveDays != null && effectiveDays >= 0)
  ? effectiveDays
  : task.duration;

// After
const days = task.duration;
```

同样，`totalValue` 汇总处也改为直接用 `t.duration`。

`batch-effective-time` API 与 `effectiveDaysByUnitId` 的其余用途（人天展示、打卡记录等）保持不变，只有成本计算这一路不再依赖它。

## Consequences

| 维度 | 结果 |
|------|------|
| 成本语义 | 每条任务按自身排期工期独立计费，叠加不去重 |
| 计算一致性 | 界面显示成本 = Σ(各任务工期 × 日费率)，与直觉一致 |
| 后端影响 | 无，API 保留 |
| 可逆性 | 高，恢复只需把 `effectiveDays` 分支加回 |
| 潜在问题 | 同一人多任务重叠时，项目总成本会高于实际人力支出（有意为之） |

## 补充 (2026-06-05): 清理残留去重 + 断开前端调用

### 背景

ADR 当时只改了 `WorkUnitList.getTaskCost`，但 `effectiveDaysByUnitId` 仍残留在两条计算路径里，导致"叠加去重"实际仍在生效，与决策矛盾：

- `projectList/calculations.ts` —— **项目级内部成本**仍用去重天数覆盖工期。
- `QuotationList/hooks/useTaskSorting.ts` —— 报价列表按成本排序仍用去重天数（且该 hook 当前未被调用）。

同时核查发现：当初声称保留的"资金面板/人天展示"用途**在代码中并不存在**（`FinancialCenter` 收了 prop 但从未使用），即 `effectiveDaysByUnitId` 已无任何合法消费方。

### 本次决策

1. **前端彻底移除** `effectiveDaysByUnitId`：删两条计算路径的去重分支，统一用各任务自身排期天数；逐层拆除 prop 传递链（`FlowProvider` 状态/context/缓存、`FlowDashboard`、`projectList`、`WorkUnitList`、`QuotationList`）。
2. **删除前端 API 客户端** `shared/api/costs.ts` 及 `client.ts` 注册 → `POST /flow/costs/batch-effective-time` 前端不再发起。
3. **后端接口刻意保留**（`server/forge_server/api/v1/flow/costs.py`）：暂不删除，作为可回滚锚点与未来潜在用途；当前处于"无前端调用方"的孤立状态。后续若确认长期无用，再单独评估下线。

### 影响

- 项目总成本 = Σ(各任务工期 × 日费率)，与单任务成本加总一致。
- 网络层不再出现 `batch-effective-time` 请求。
