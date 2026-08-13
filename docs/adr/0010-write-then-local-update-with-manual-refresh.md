# ADR-0010: 刷新策略采用「写后本地即时更新 + 手动刷新兜底」，DB 异步推送押后

- 日期: 2026-06-08
- 状态: Accepted
- 决策人: 阿皓、kiki

## Context（背景）

排查「创建任务后 UI 刷新很慢、甚至要手动刷新才出现」时，发现 flow 的 mutation 刷新链路存在系统性问题：

1. **写后全量重读反模式**：`FlowProvider.handleAddWorkUnit` 创建成功后立刻 `api.workUnits.getAll()` 拉**全系统**任务（含每条的 kind/detail/timeSpans 完整 view）再整表 `setWorkUnitViews`。任务越多越慢，是典型的 read-after-write 全量拉（正是 ADR-0002 路线图要治理的对象）。
2. **被循环放大成 N 倍**：任务创建机制层 `runTaskCreate` 对每个 payload `await onAddWorkUnit(...)`，外包多分类 1→N 展开、批量/连续创建时退化为 N×（create + 全量 getAll）串行往返，慢成倍数。
3. **刷新方式各处不统一**：`handleAddWorkUnit` 走全量 getAll；`handleUpdateWorkUnit`/`handleDeleteWorkUnit`/`handleBulkDeleteWorkUnits` 已是本地补丁 + 失败兜底 reconcile；`handleAddTask`（Timeline 创建）仍全量 getAll。同一模块对「写完怎么刷新」没有统一心智。
4. **没有用户可控的兜底入口**：本地 state 与服务端一旦漂移（部分失败、并发、幽灵任务），用户没有手动对账的手段，只能刷新整页。

不收敛的话：每个写操作各自决定刷新方式；慢与放大持续；本地/服务端漂移无人工兜底。而一步到位上 DB 异步推送（WebSocket / SSE 服务端主动下发变更）成本高、链路复杂，不宜在当前阶段强推。

## Decision（决定）

把 flow 所有 mutation 的「写完怎么让 UI 最新」统一为**三层刷新心智**，并明确当前只落地前两层、第三层押后：

**1. 写后本地即时更新（主路径，零网络重读）**
- 写操作成功后，用**前端提交的数据**（unit / detail / timeSpans + 已在内存的 kind/status/project/user 字典）本地拼/改/删对应的 `WorkUnitView`，直接 patch 进 `workUnitViews`，**不再 read-after-write 全量拉**。
- 创建走新增工厂 `buildLocalWorkUnitView`（`shared/utils/`）；更新/删除走 `setWorkUnitViews(prev => map/filter)`。
- **关键约束：本地拼装一律用「前端提交的 unit」而非「create() 的返回值」**。后端 create response 字段可能不全（如缺 `work_kind_id`），用它拼出的 view 因 `kind` 缺失会被列表按 `detailTableCode` 过滤掉，表现为「创建了但不显示」。id 本就是前端生成的 UUID，提交数据天然完整。

**2. 手动刷新按钮（用户兜底对账）**
- 任务列表工具栏提供刷新按钮，调 `reconcile()`（`useWorkUnitsSync`）做一次全量对账，覆盖本地与服务端的细微字段差 / 漂移 / 幽灵任务。
- 写操作**失败**时自动 `reconcile` 回滚到服务端真相（已有），与手动按钮同一入口。

**3. DB 异步推送（押后，终态）**
- 服务端主动下发变更（WebSocket / SSE）让多端实时一致，是理想终态，但属较复杂的异步链路。**本阶段不做**，待前两层稳定、且业务确有多端实时需求时再单独立项。

## Consequences（后果）

- **正面**：创建即时显示、连续/批量创建消除 N 倍全量往返；mutation 刷新心智统一为「本地补丁优先、手动刷新兜底」；用户有了可控的对账入口；与 ADR-0002 路线一致地拔掉了一处 read-after-write 全量拉。
- **负面 / 新约束**：
  - 本地拼的 view 是前端自行拼装，可能与后端规范化结果有细微字段差（如后端补的默认值 / 衍生字段），依赖手动刷新兜底对齐，不追求强一致。
  - 该策略需**逐路径贯彻**：当前已落地创建路径（`handleAddWorkUnit`）；`handleAddTask`（Timeline 创建）等仍是全量 getAll，待统一改造。
  - 多端不实时：A 端的写在 B 端不会自动出现，需 B 端手动刷新——这是押后第三层的已知代价。
- **中性 / 后续配套**：
  - 把 Timeline 的 `handleAddTask` 等剩余全量 getAll 路径逐个迁到本策略。
  - 第三层 DB 异步推送独立立项；届时本策略的本地补丁可作为推送到达前的乐观显示层保留。

## Alternatives considered（备选方案）

- **维持写后全量 getAll（现状）**：放弃。慢且被创建循环放大成 N 倍，正是本次问题根因。
- **用 `create()` 返回值拼本地 view**：放弃。后端 create response 字段不全，拼出的 view 缺 `kind` 被列表过滤，表现为「创建成功却不显示」。改用前端提交的 unit。
- **React Query 全量 `invalidateQueries` 重拉**：押后。语义上仍是全量重读，只是换了触发方式，未解决「慢 + 放大」；可作为手动刷新按钮的等价实现，但不作为写后主路径。
- **一步到位上 DB 异步推送（WebSocket/SSE）**：押后。能根治多端实时，但异步链路复杂、成本高；先用「本地更新 + 手动刷新」过渡，待需求与稳定性到位再做。
