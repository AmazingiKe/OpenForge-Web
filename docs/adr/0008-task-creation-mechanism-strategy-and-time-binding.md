# ADR-0008: 任务创建收敛为机制/策略分层，时间定性为任务子实体

- 日期: 2026-06-06
- 状态: Accepted
- 决策人: 阿皓、kiki

## Context（背景）

排查「制作任务第二次创建失败、且前端无任何报错」时，发现 flow 任务创建链路存在系统性问题：

1. **两套平行创建逻辑**：`useTaskForm.ts`（428 行，架构正确）是**死代码**从未被引用；`WorkUnitList.tsx`（2443 行上帝组件）自己 inline 重写了一套 `executeTaskSubmit / handleCreateShotClick`。两套的 detail 构建分支几乎逐行雷同，连缺陷一起复制（两处都有 `if (!workKind || !todoStatus) return` 的静默 return，正是本次 bug 的退出点）。
2. **后端入口 `create_work_unit` 是半上帝函数**：批量展开（OUTSOURCE 多分类）、唯一性校验（PRODUCTION 去重）等业务规则硬编码在入口 `if detail_table_code == 'XXX'` 分支里，未下沉到已有的 `DetailService` 策略层。
3. **错误被静默吞掉**：`FlowProvider.handleAddWorkUnit` 创建失败仅 `console.error`，UI 零反馈 —— 用户「点了没反应也不知道为什么」。
4. **行为开关是死配置**：`work_kind_categories` 早已定义 `requires_time_span / allows_time_span / requires_project / requires_assignee / default_duration_days`，但创建链路一次都没消费（项目必填硬编码、time_spans 一刀切总建）。
5. **时间语义被旧措辞模糊**：`docs/backend/flow/specs` 旧说明用「投影 / 多重投影」描述 WorkTimeLink，容易被理解为「一个 TimeSpan 可被多个任务投影（N:M 共享）」，与实际业务意图不符。

不收敛的话：每加一种业务类型要改两处前端 + 改后端入口；缺陷在复制粘贴中扩散；时间归属语义长期含糊。

## Decision（决定）

把「创建任务」这件事统一为 **机制（通用流程） + 策略（各业务规则）** 的分层，前后端同构；并对时间语义做出明确定性。

**1. 机制/策略分层**
- **机制**（业务无关、唯一）：校验 → 展开 → 落库 → 错误冒泡 → 收尾。后端入口 `create_work_unit` 瘦身后拆出四个内部原子：`_persist_work_unit`（任务本体）、`_create_time_span`（时间创建）、`_bind_time_span`（时间绑定）、`_create_one`（组合单元，单建直接调、批量循环调）；前端对应 `useTaskCreation`。
- **策略**（每业务一份壳）：业务规则下沉到各 `DetailService` —— `validate_create_data`（字段语义）、`expand_create`（批量展开，如 OUTSOURCE 多分类 1→N）、`check_conflict`（唯一性校验，如 PRODUCTION `(project, code, step)` 409）。前端以 `STRATEGIES` 注册表镜像，与后端 `DetailServiceFactory._services` 对称。
- 新增业务类型 = 只加一个策略，入口与工厂均不改。

**2. 时间定性为任务的子实体**
- `TimeSpan` 是 `WorkUnit` 的**组成部分（子实体）**，`WorkUnit` 是聚合根。
- **一个任务 = 多个时间段的组合（任务 1 : N 时段）**。时间独立建表只为支持「一任务多段」。
- **时间段不跨任务共享**（业务上没必要，不是 N:M）。每段时间**必须依附一个任务**才有意义（无孤儿时间）。
- 删任务 → 级联删它的所有时间段（组成部分不能脱离整体存活）。
- 「投影 / 多重投影」措辞收紧为「子实体 / 多段组成」。
- **实现保证**：时间创建（`_create_time_span`）与绑定（`_bind_time_span`）拆为两个独立原子，仅由 `_create_one` **成对、同事务**调用，且 `_create_time_span` 不对外暴露 —— 「孤儿时间」由结构杜绝，而非靠规则记得校验。前端「时间轴后绑排期」复用同一对原子。

**3. 绑定由行为开关驱动，机制不硬编码**
- 是否构建 time_spans、项目/执行人是否必填、默认排期天数，全部读 `work_kind` 的 `allows/requires_time_span`、`requires_project`、`requires_assignee`、`default_duration_days` 决定。

**4. 错误链路打通**
- 创建失败不再静默：后端 409/400 如实抛出，前端机制层 try/catch 后把后端信息呈现为内联提示（如 `DUPLICATE_TASK → 该编码+环节已存在`）。

## Consequences（后果）

- **正面**：创建逻辑从两套收敛为一套；业务规则集中在策略，新增业务零侵入入口；时间归属语义明确；行为开关真正生效；失败可见，根治「无反应无报错」。
- **负面 / 新约束**：
  - N:1 不变量（建 span 必同事务绑任务、一 span 最多一条 active link、删任务级联清）**只能在服务层守**，DB 层管不住（`TimeSpan` 无指向任务的外键）。
  - 前端需删死代码（`useTaskForm.ts`、3 处 inline 初始表单、重复 `buildTimeSpans`、`(code,环节)` 预检），改动面不小，需 4 种业务 E2E 回归。
- **中性 / 后续配套**：后端入口下沉 + 时间创建/绑定原子拆分已完成并验证（单建 200 / 重复 409 / 异环节 200 / 多镜头多工序灌数据回读 time_spans 均 1:1 绑定无孤儿）；前端 `useTaskCreation` + 策略层尚待落地，落地时复用后端同款 `_create_time_span` + `_bind_time_span` 成对语义。

## Alternatives considered（备选方案）

- **保留两套平行逻辑（现状）**：放弃。冗余 + 缺陷复制，正是本次 bug 的温床。
- **后端入口保留 `if detail_table_code` 硬编码**：放弃。半上帝函数，加业务要动入口，违背机制/策略分离。
- **时间按 N:M 可共享（延续「投影」措辞）**：放弃。删除要引用计数、改一段影响多任务、语义混乱，且**业务上无共享必要**。
- **给 `TimeSpan` 加 `work_unit_id` 外键、删 `WorkTimeLink` 中间表**：放弃（理想但不值）。FK 能让 DB 直接保证「时间必依附任务 + 级联删」，但改表涉及生产数据迁移，成本 > 收益（仅省一次 join）；故保留中间表，N:1 约束在服务层守。
- **前端保留 `(code, 环节)` 重复预检**：放弃。与后端 409 双份维护同一规则，易漂移；改为后端为准、前端只呈现 409。
