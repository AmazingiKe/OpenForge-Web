# ADR-0009: 时间线布局下沉到 WorkTimeLink，多段经投影层渲染

- 日期: 2026-06-08
- 状态: Accepted
- 决策人: 阿皓、kiki

## Context（背景）

ADR-0008 已确立「一个任务 = 多个时间段的组合（WorkUnit 1:N TimeSpan）」，后端数据链路（`WorkTimeLink` 关联表 + `GET work_units` 已 join）也已就绪。但时间线**用不起来多段**，且布局层是早期开发的衍生包袱：

1. **三处 `timeSpans[0]` 塌缩**：`FlowProvider.tsx` 的 `legacyTasks`（:609）只取首段、`handleUpdateTask`（:629）恒锚首段；`Timeline.tsx` 全程用 `task.id = unit.id` 作唯一身份 —— 同一任务的多段无法各自成条（bar）、无法各自选中/拖拽。
2. **影子布局表 `TimelineLayoutPref`**：`work_unit_id` 带 **UNIQUE** 约束 —— 一个任务只存得下一行布局。这正是上层「只敢取首段」的制度性根源：布局表一任务一行，多段就没有各自的落脚处。
3. **稳态仍跑泳池算法**：`calculations.ts::packTasksIntoLanes` 对没有 `row_index` 的 bar 跑 O(n²) 碰撞检测自动分泳道。bar 一多即成性能热点，且每次渲染重算，位置不稳定。
4. **创建链路双入口**：QuotationList 弹窗已收编进策略层（`runTaskCreate` + `strategies/`，ADR-0008 落地），但 Timeline 画布创建仍走 `FlowProvider.handleAddTask` 的 inline 单段老代码 —— ADR-0008 批判的「两套平行逻辑」的残留。

不收敛的话：多段能力永远是死的；布局影子表与关联表双份维护同一「任务×时段」关系；泳池算法持续吃性能。

## Decision（决定）

引入**时间线投影层**统一消费多段，并把**布局下沉为 `WorkTimeLink` 的产物**，废弃 `TimelineLayoutPref` 影子表。

**1. 布局归属 `WorkTimeLink`，不是 `TimeSpan`**
- 一条 bar 的真身是 `WorkTimeLink`（任务×时段的关联实例），不是 `TimeSpan`（只记物理起止时刻）。
- `WorkTimeLink` 增列 `row_index / is_pinned / is_hidden / version`；`TimeSpan` 保持纯净，不被 UI 字段污染。
- `TimelineLayoutPref` 停用，**保留不删**（遵零删除铁律），标 `@deprecated`。

**2. 每条 bar 持久化行号，稳态不跑泳池**
- 每条 link/bar 落库即带 `row_index`，前端 O(1) 直读直摆。
- `packTasksIntoLanes` 第二步（自动碰撞分泳道）退化为仅「新建未落库瞬间」兜底；稳态全走持久化行号。
- 位置由用户拖拽决定并落库，系统不自动 repack —— 对齐「布局表记录用户手动摆放偏好」的原始语义。

**3. 多段经前端薄投影层渲染**
- 新增 `useTimelineProjection`：`workUnitViews.flatMap(span → TimelineItem)`，是**唯一**遍历多段的地方。三处 `timeSpans[0]` 塌缩从此根除。
- 投影是纯结构变换（1 unit × N span → N item），无业务语义，留前端；后端已 join，不另开扁平端点双维护。
- bar 身份用复合 key `encodeTaskKey(unitId, spanId)`（`shared/utils/taskKey.ts`，禁字符串硬拼）；`applyTaskUpdate` 已按 `spanId` 精准更新（:450），写回零改。

**4. 创建孤岛收编**
- `handleAddTask` 接入 `runTaskCreate`，消掉 Timeline 画布的 inline 单段老代码，与弹窗共用同一机制/策略层。

## Consequences（后果）

- **正面**：多段真正可见可拖；布局与「任务×时段」关系合一（link 即 bar 即布局），消除影子表双维护；稳态零泳池，位置稳定且 O(1)；创建逻辑收敛为一套。
- **负面 / 新约束**：
  - `WorkTimeLink` 从「纯解耦关联」变为「也承载 UI 偏好」—— 关注点轻微耦合，换取消除整张影子表。
  - `row_index` 仍单值，`user` / `project` 双视图**共用一套行号**（沿用现状，本次不扩）。双视图独立布局留后续 ADR。
  - 新建 bar 需在创建时给初始 `row_index`（取用户点击行），否则回退瞬间兜底排布。
  - 数据迁移：`TimelineLayoutPref` 现存数据回填到对应 unit 的**首条 link**，多段其余 link 行号留空走兜底。
- **中性 / 后续配套**：删段（删 bar = 删该 link+span，末段才级联删 unit）需后端删段原子，待查是否已有；`buildTimeSpans` 多段输出 + 弹窗多段录入 UI 为 v2。建议分期：v1 = 投影层 + 多段可见可拖 + 稳态零泳池；v2 = 删段 + 多段录入 + 收编。

## Alternatives considered（备选方案）

- **布局并入 `TimeSpan`（阿皓初版方向）**：放弃。行号是 UI 视角，塞进「物理时间片」实体稀释其数据语义；bar 的真身是 link 不是 span。
- **`TimelineLayoutPref` 加 `time_span_id` 软挂续命**：放弃。保留影子表 = 与 `WorkTimeLink` 双份维护同一「任务×时段」关系，违唯一定义。
- **新建「任务→时段」索引表供前端快取**：放弃。`WorkTimeLink` 本就是该索引，新建表纯属字段膨胀。
- **布局软挂 + 查不到跑泳池兜底**：放弃。不满足「每条 bar 持久化位置、前端不算」的诉求；位置不稳定。
- **后端出扁平 timeline-items 端点**：放弃。与现有嵌套 `WorkUnitView` 双维护同一份数据两种形状；纯结构投影留前端薄 selector 即可。
- **在 `LegacyTask` 内存里拼复合 id 打补丁（不重构表）**：放弃。补丁式分散在三处，垂直布局仍被迫「整任务共享一行」，治标不治本。
