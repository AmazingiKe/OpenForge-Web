# ADR-0012: 段级执行人下沉到 WorkTimeLink，成本按段执行人计费

- 日期: 2026-06-11
- 状态: Accepted（决策锁定，实施延后——需求到来时按本 ADR 执行）
- 决策人: 阿皓、kiki

## Context（背景）

ADR-0008/0009 确立的领域模型中，「人」只有一个锚点：

```
WorkUnit (assignee_id 执行人)
   └── WorkTimeLink  ← bar 的权威身份（row_index/is_pinned 等布局已住此，ADR-0009）
          └── TimeSpan (纯物理起止时刻)
```

时间段 1:N 依附任务，但**只认任务不认人**——设计之初未考虑「任务的不同时间段可以交给别人分担」。实际制作中（CG 排期常态）同一任务跨周换人/分段分担是真实需求，当前模型下的表现：

1. 时间线竖拖一条 bar 到别人行 = 改 `unit.assignee_id` = **整个任务所有段全部换人**（`FlowProvider.tsx` handleUpdateTask 的 userId 分支），无法只给出一段。
2. 唯一 workaround 是按人复制任务，会污染任务列表、报价与状态统计，语义错误。

同期审查发现成本计算的两个现存实现缺陷（与分担无关，今天就在算错）：

- `projectList/calculations.ts` 项目成本只累计 `timeSpans[0]`，多段任务的后续段成本凭空丢失；
- `financial-center/utils.ts` 全部段统一用**首段开始日期**查费率，跨调薪日的任务后段按旧费率计。

且两处口径互不一致（节假日剔除、天数算法均不同）。成本计算仅存在于前端这两个函数，后端无同款逻辑（已核实 `forge_server/modules/flow` 无成本计算）。

## Decision（决定）

### 1. 语义重定义：「责任」与「资源」两个正交维度

| 维度 | 回答的问题 | 锚点 |
|------|-----------|------|
| 责任 | 这是谁的任务（状态推进、归属、列表） | `WorkUnit.assignee_id`（责任执行人，唯一，不变） |
| 资源 | 谁的日历被占了、付了谁的钱 | 段生效执行人 = `link.assignee_id ?? unit.assignee_id` |

口径分裂只在「同一问题两个答案」时发生；此处是两个不同问题各一个答案，不构成分裂。

### 2. `WorkTimeLink` 增列段级执行人

```python
class WorkTimeLink(SQLModel, table=True):
    ...
    # 段级执行人覆盖：NULL = 继承 WorkUnit.assignee_id（存量数据零迁移）
    assignee_id: Optional[str] = Field(foreign_key="users.id", nullable=True)
```

- 只加不删，遵零删除铁律；存量 link 全为 NULL，自然落在「继承」语义。
- 住所选 link 不选 span：与 ADR-0009 同理——「这条 bar 给谁做」是 bar 级属性，bar 的真身是 link；`TimeSpan` 保持纯物理时间片。

### 3. 成本按段生效执行人计费（从首次实施日即生效）

```ts
// 唯一的公式形状：逐段 × 该段生效执行人在该段开始日的费率
timeSpans.forEach(({ span, link }) => {
  const executor = link.assigneeId ?? unit.assigneeId;
  actual += days(span) * getRateForDate(executor, span.startAt, rates);
});
```

理由：成本的第一性原理是「公司那几天支付的是谁的工资」；费率表（含生效日期）存在的意义即「不同人不同价」。存量数据 NULL 继承 → 实施时历史报表数字一分不变；差异只出现在未来真实分担的段上，而那正是按责任人计费会算错的地方。**先按责任人、日后再切公式**会导致已分担历史段成本回溯跳变（财务对账大忌），故公式形状一步到位。

### 4. 实施时机：决策即日锁定，代码暂不动（YAGNI）

当前无人提出分担需求，立即实施只增加制作与排查时长。需求到来时按以下分期执行：

- **Phase 1**：模型迁移（加列）+ 投影层 `userId: link.assigneeId ?? unit.assigneeId` + 时间线拖拽语义（拖 bar = 段级写 link；任务编辑弹窗改人 = 任务级写 unit）+ undo 链路补 link.assignee 的 forward/inverse。
- **Phase 2**：成本两函数切逐段公式（顺手修掉 `timeSpans[0]` 与费率日期两个现存 bug，两页口径统一）+ 财务中心按人分组视图分组键同步用段执行人。
- **Phase 3**：撞期检测/个人负载认段执行人（`time_span_service.py` 按 `WorkUnit.assignee_id` 的 join 叠加 link 覆盖）+ 状态面板、AI 聚合器、企微提醒等次级消费方。

其中 Phase 2 的两个现存成本 bug **不依赖分担功能**，可提前单独修复（修复形状即第 3 节公式去掉 link 部分）。

## Consequences（后果）

- **正面**：分担成为段级显式例外，不分担的任务复杂度零增加；钱跟实际干活的人走，成本数据真实；时间线视觉占用、撞期、负载、成本四者口径统一到「段执行人」；workaround（复制任务）被根除。
- **负面 / 新约束**：
  - 「我的任务」（责任）与「我的排期/负载」（资源）从此是两个口径，所有统计页面需明确选边——选错边的表现是「B 分担了 2 天但 B 的负载面板看不到」。
  - 拖拽语义出现两层：时间线拖 bar 改段、弹窗改任务责任人；交互上需让用户可感知差异。
  - `WorkTimeLink` 进一步从纯关联表演化为「bar 实体」（布局 + 执行人），延续 ADR-0009 的耦合方向，接受。
- **中性 / 后续配套**：`SpanAssignDialog` 候选过滤、按人批量操作等跟随 Phase 1 调整；双视图独立布局（ADR-0009 遗留）与本 ADR 正交。

## Alternatives considered（备选方案）

- **拆任务（每人复制一个任务）**：放弃。任务列表/报价/状态统计被 N 倍污染，「一个镜头任务」的领域语义被打碎。
- **新建 M:N 分配实体（span × user × 占比）**：放弃。除非出现「同一段多人同时做 + 比例分摊」需求，否则过度设计；届时可从 link.assignee_id 平滑升级。
- **执行人放 `TimeSpan`**：放弃。span 是纯物理时间值对象，不沾业务归属（与 ADR-0009 拒绝布局入 span 同理）。
- **严守版：钱与时长永远归任务责任人，段执行人只影响显示行与撞期**：放弃。资源口径拧巴（同一段时间负载页面是 B 的、财务页面是 A 的）；且日后切公式会造成已分担历史段报表回溯跳变。其「统计单锚点」的优点由本 ADR 的责任/资源二维划分等价承接。
