# ADR-0011：时间线泳池渲染确定性与显式整理

- 状态：Proposed
- 日期：2026-06-09
- 关联：ADR-0009（布局下沉 WorkTimeLink 与多段投影）

## 背景

ADR-0009 把 `row_index` 下沉到 `WorkTimeLink`（一条 bar = task×timespan）后，泳池排布暴露三个缺陷：

1. **闪动**：同号（同 row_index）同时刻的多条 bar，靠 `(laneIndex, startAt)` 排序定上下；二者全等时退化到数组顺序，后端 `getAll()` 返回顺序一抖 → bar 跨刷新换行。
2. **行号失控**：若把 `row_index` 当绝对坐标直接起放，用户拖到第 50 行就渲染 50 条空泳道 → 必然炸。
3. **脏数据无人收**：现网存在两条 link 同 `row_index=2` 且时间重叠（`2d180109`/`932c6d78`），强制塞同一行 → 重叠互争。

## 决策

确立泳池四性质：**绝对语义保体验 + 配置驱动硬 cap 防炸 + id 稳定定序治闪 + 显式整理可撤销**。后台定时巡回与强制吸附均为反模式，拒绝。

### 1. 拖拽：row_index 绝对语义

bar 落在用户拖到的那一行，`row_index` 写回 DB。保留「拖到下面就待下面」的产品手感，不自动吸附。

### 2. 渲染：纯函数排布 + 硬 cap 钳制

- 渲染期每帧由纯函数从 DB 的 `row_index`（期望锚点）算出真实落行，**不回写**。
- 时间重叠时按 `row_index` 定上下序，冲突下推到下一无重叠行。
- **硬 cap**：渲染前把 `row_index` 钳制到 `[0, MAX_LANES-1]`。即便 DB 有脏的 `row_index=50`，渲染也不撑出 50 行。
- `MAX_LANES` 来自系统公用配置 `timeline.maxLanes`，禁前端硬编码。

### 3. id 稳定定序（治闪根因）

排序键追加终极兜底：`(row_index 升, startAt 升, task.id 升)`。`task.id = encodeTaskKey(unitId, spanId)` 全局唯一且不变 → 同号同时刻的 bar 永远同序，落同一行，跨刷新/重拉零闪动。

### 4. 整理：选中条触发，压实归一，乐观写回，可撤销

- **粒度**：作用于用户选中的时间条（复用 ADR-0009 复合键多选），非整条时间线 → 无全量重排卡顿，精准快。
- **归一**：把选中条按当前 `row_index` 序压实成连续 `0,1,2…`，抹掉空行。
- **避让（方案 B）**：压实时把「选中条日期段 × 目标行」与**所有条（含未选中）**做碰撞检测，撞则下推避让 → 不压到未选条头上。对照集从选中集扩成全集，复杂度 O(条数×行数)，时间线规模下毫秒级，无感。
- **写回 + 乐观**：走与拖拽同一条乐观链路（本地 patch → 写队列 → mutation history），批量 `updateLinkLayout` 逐条提交 → **整理可撤销**（进 undo 栈）。

### 5. 系统公用配置表

新建 `system_configs`，对齐 `UserPreference` 范式（点分 key 命名空间 + 常量注册表 + 镜像 MD + JSONB value + version 乐观锁），去掉 `user_id`，`key` 全局唯一。

- 模型：`modules/organization/models.py::SystemConfig`
- 注册：`modules/organization/system_config_keys.py` → `TIMELINE_MAX_LANES = "timeline.maxLanes"`
- 文档：`docs/backend/organization/system-config-keys.md`
- `timeline.maxLanes` 为首个键，建议默认 12。

## 权衡

| 维度 | 本决策 | 被否方案 |
|---|---|---|
| 体验 vs 收紧 | 拖拽绝对（保体验）+ cap 兜底（防炸） | 全压实吸附：孤条拖到第 3 行被吸回 0 行，违和 |
| 整理时机 | 用户显式点（选中条） | 后台定时巡回：浪费、陈旧、写风暴、并发抢 link、多端不一致 |
| 整理粒度 | 选中条 | 整条时间线：全量重排卡顿 |
| row_index 真实性 | 渲染期纯函数算（A） | 下推后回写（B）：写风暴 + 并发抢 link |
| 配置归属 | 系统公用表（全局规则） | user 配置表：语义错位（全局规则塞个人表） |

## 影响范围

- 后端：`modules/organization/models.py`（+SystemConfig）、`system_config_keys.py`（新）、配置读写 API、迁移（`ALTER`/建表 `create_all`）。
- 前端：`features/flow/components/timeline/calculations.ts`（id tiebreak + cap 钳制 + 压实归一）、整理工具 UI（选中态触发）、配置拉取与消费、`FlowProvider` 整理走乐观链路。

## 备注

现网脏数据（`2d180109`/`932c6d78` 同 row_index=2）无需手动修：新算法下第二条同时刻自动下推 + id 定序 → 每次同条在上，脏数据被自然吸收；用户亦可选中后一键整理永久归一。
