# ADR-0002: API 演进路线（治理 read-after-write 全量拉与 N 跳更新）

- 日期: 2026-05-20
- 状态: Accepted（仅作为路线冻结，不代表立即开工）
- 决策人: 阿皓

## Context

撤销重构（[ADR-0001](0001-undo-mutation-queue.md)）落地后，一个意外的观察暴露出来：撤销视觉延迟主要不是前端架构问题，而是 **API/网络层架构问题**。

排查单次撤销的链路：

```
撤销开始
 ├─ ① await api.workUnits.update          (写：unit + timeSpan)
 ├─ ② await api.timelineLayoutPrefs.get   (读：拿乐观锁 version)
 ├─ ③ await api.timelineLayoutPrefs.update(写：行号)
 ├─ ④ await api.workUnits.getAll          (读：全量回拉对账)
 │       setWorkUnitViews(...)            ← 用户在这一刻才看到撤销
 └─ ⑤ await api.timelineLayoutPrefs.getAll(读：全量回拉对账)
```

5 个串行 HTTP 跳，前 4 跳走完才有视觉反馈，内网约 120-220ms。

进一步拆解，这套网络结构有 7 类问题，按对系统上限的影响排序：

### 一级硬伤
- **R1. Read-after-write 全表拉取**：每次写后 `getAll()` 整张表，I/O 与解析成本线性涨
- **R2. 缺服务端推送（SSE / WebSocket）**：所有"知道服务端是否变了"靠轮询或 fetch，多端协作无 ground truth

### 二级问题
- **R3. 缺 batch / transaction 端点**：拖动一次拆成两条独立写 + 两条对账读
- **R4. 乐观锁强制 GET-before-PUT**：客户端不缓存 version，HTTP 也没用 `If-Match` / ETag，每次更新多一跳
- **R5. API 粒度跨域**：`workUnits.update(id, unit, detail, timeSpans)` 一个端点干三类资源的事

### 三级问题（已引入但没用好）
- **R6. React Query 接入只挡了幽灵任务一处**：work_units / layoutPrefs 没用 `useQuery` 包装，失去 stale-while-revalidate、局部 invalidation、cross-component cache
- **R7. 缺分页 / cursor**：`getAll()` 字面意思就是全拉，过几百条就崩

## Decision

冻结演进路线如下，按优先级排序。**本 ADR 不立即开工**，只作为后续每一次 API 改动的判断依据，避免凭印象拍。

### Phase 1（治标，对当前痛点立竿见影）

| 编号 | 动作 | 收益 |
|---|---|---|
| **P1.1** | 实现 `PATCH /work-units/{id}/transaction` 复合端点：一次接收 unit patch + timeSpan patch + layoutPref patch + version，在服务端单事务执行 | 撤销 / 拖动从 4 跳合并为 1 跳；事务一致性 |
| **P1.2** | layoutPref 改 `If-Match: <version>` header，废弃 GET-before-PUT | 每次更新省 1 跳 |
| **P1.3** | 写操作响应体直接返回更新后的实体快照（而非靠客户端再 getAll 拉一次） | 写后省掉对账跳 |

预期成果：单次撤销 5 跳 → 1 跳，~200ms → ~40ms。

### Phase 2（治本，铺路给乐观撤销与未来扩展）

| 编号 | 动作 | 收益 |
|---|---|---|
| **P2.1** | `work_units` / `layoutPrefs` 全面接入 React Query `useQuery`，移除 FlowProvider 里手写的 `useState + setState` 链路 | 自动缓存、自动去重、跨组件共享、局部 invalidation |
| **P2.2** | 写操作改用 React Query `useMutation`：`onMutate` 写 cache 做乐观 → `mutationFn` 发请求 → `onSuccess` 用响应体更新 cache | 撤销和正向操作走同一条乐观更新管线，治掉 ADR-0001 提到的"不对称"问题 |
| **P2.3** | 把 `applyTaskUpdate` 拆成 `applyLocalPatch + persistToServer`，由 `useMutation` 编排 | 与 ADR-0001 衔接，乐观撤销正式落地 |

### Phase 3（数据上规模前必须）

| 编号 | 动作 | 收益 |
|---|---|---|
| **P3.1** | `GET /work-units` 改为 cursor-based 分页，前端按视窗范围拉取（Timeline 已经有日期窗口） | 支撑数千条任务 |
| **P3.2** | 增量同步：`GET /work-units?since=<ts>` 返回自时间点以来变更，配合 ETag / Last-Modified | 切窗 / 静默刷新只拉增量 |
| **P3.3** | 拆 API 粒度：`/work-units/{id}/time-spans/{spanId}`、`/work-units/{id}/details` 各成子资源 | 领域边界清晰，schema 不再八爪鱼 |

### Phase 4（多端 / 实时协作时再考虑）

| 编号 | 动作 | 收益 |
|---|---|---|
| **P4.1** | 服务端 SSE 通道推送变更事件 `event: work-unit.updated` | 多端实时一致，去掉所有轮询 |
| **P4.2** | 客户端订阅 SSE，事件直接 patch React Query cache | 零延迟看到他人改动 |

单人内网环境暂不需要，写在这里是为了将来不再凭印象决定要不要做。

## Consequences

### 正面
- 把"API 慢"从模糊感受变成具体可度量的路线
- 每次 API 改动有判断依据：先确认动的是 P1 / P2 / P3 / P4 哪条，避免重复发明轮子
- 给 ADR-0001 提到的"乐观撤销"指明了前置依赖（Phase 2）

### 负面
- 任何一条都需要前后端协同；动 endpoint 形状意味着兼容期
- P2.1（React Query 全面接入）会触及 FlowProvider 的大部分 handler，是高风险重构
- 路线写下不代表会执行；要警惕路线膨胀成"永远在 Phase 1"的纸面规划

### 中性
- 当前 `applyTaskUpdate` 的"写后 getAll 对账"模式是 Phase 1.3 落地前的过渡形态，可接受
- React Query 已经装好（ADR 没专门记录），未来只需扩用，不需要重新论证选型

## Alternatives considered

### 完全重做后端（GraphQL / tRPC）
**放弃理由**：当前 REST 端点已经在生产跑半年，重做收益不抵迁移风险。RPC 化是 Phase 3 之后才值得评估的事。

### 引入第三方实时同步层（PowerSync / Replicache / Triplit）
**放弃理由**：单人内网用大炮打蚊子；这些方案的供应商绑定也是长期债务。
若未来真要上多端协作，再单开 ADR 评估。

### 当前路线维持不变（接受撤销慢）
**放弃理由**：撤销延迟可感知，且数据增长后会扩散到所有写操作。不能再拖。

## 触发执行的信号

不要一上来就排期。明确的触发条件：

| 信号 | 触发哪个 Phase |
|---|---|
| 撤销 / 拖动延迟有用户抱怨 | Phase 1 |
| FlowProvider 又一次出现"setState 与服务端不同步"类 bug | Phase 2 |
| `workUnits.getAll()` 单次响应超过 500KB | Phase 3 |
| 出现"两个人同时改一个项目"的需求 | Phase 4 |

## 相关代码

- 当前的写操作执行器：`client/src/features/flow/FlowProvider.tsx` 的 `applyTaskUpdate`
- 当前 API 客户端：`client/src/shared/api/`（workUnits / timeSpans / costs / timelineLayoutPrefs 等）
- 后端路由：`server/forge_server/api/v1/flow/`
- 撤销系统：[ADR-0001](0001-undo-mutation-queue.md)
