# 状态面板 AI 建议接入方案

## 一、现状

- **前端**：[StatusPanel.tsx](client/components/StatusPanel.tsx) 中「我」视图下有一张 **「AI 状态分析与建议」** 卡片（约 1115–1159 行），展示 `personalStats.aiAdvice` 与 `personalStats.aiTone`。
- **数据来源**：`aiAdvice`、`aiTone` 由**本地 useMemo**（约 479–493 行）根据本周负荷指标计算：
  - `highLoadDays`（日负荷 ≥150 的天数）、`tightDays`（≥115）、`veryLowDays`（≤25）、`weeklyLoadScore`（工作日平均负荷）
  - `energyStatus`：Balanced / Tight / Risk
  - 固定话术：如「本周节奏整体健康…」「本周出现 X 天明显过载，建议…」「本周节奏偏紧，建议…」「本周相对舒缓，适合…」
  - `aiTone`：`positive` | `neutral` | `warning`，用于卡片背景色（emerald / amber / rose）
- **未调用任何后端 AI 接口**，与总资金走向 AI 经营分析接入前的情况类似。

---

## 二、目标

- 在状态面板中接入**真实 AI 建议**：按「当前查看的用户 + 当前选中的一周」生成个性化状态分析与建议。
- 原则与总资金方案一致：**不自动刷新**（进入/切换周不自动调 AI）；优先 **GET 已保存结果**；仅用户点击「生成 AI 建议」时调用接口；可选**按用户+周存入 DB**，便于多端一致与回溯。
- **核心诉求**：建议要**贴切、能真正帮到当事人**，具备**强烈的人文关怀**——例如根据其参与的项目与压力情况给予安慰（如「XX 项目本周压力较大，辛苦了」）、先共情再给建议，而非冷冰冰的操作指引。

---

## 三、人文关怀与语气（核心）

- **定位**：状态面板的 AI 建议是**对当事人本周状态的一句关怀与建议**，不是系统告警或任务清单。语气应**温暖、共情、肯定付出**，让人感到被看见、被关心。
- **压力大时**：先**安慰与共情**（如「本周 XX 项目压力不小，辛苦了」「节奏偏紧，注意劳逸结合」），再给 1～2 条**轻量、可执行**的建议（如「可以和 Lead 同步下优先级，把非关键项顺延」），避免只丢一句「建议尽快和制片同步」式的冷话术。
- **结合项目**：若传入本周涉及的**项目名称、任务数量、截止压力**等，AI 应能**点名项目**（如「你的《XX》项目本周交付压力较大」）或结合具体情境给建议，让当事人觉得「这话是写给我的」。
- **节奏舒缓时**：可肯定其节奏健康、鼓励适度休整或蓄力，同样带一点人情味（如「本周节奏不错，适合整理下资产或预研下周难点」）。
- **实现方式**：在 **Prompt 设计**中明确要求 AI 扮演「关心同事状态的伙伴」，输出时**先共情、再建议**；context 中必须传入**本周涉及的项目名称列表、负荷与压力指标**，便于 AI 结合项目与压力给出贴切、有人文关怀的文案。

---

## 四、分析维度与展示

当前卡片仅需两条数据：

| 字段       | 说明 |
|------------|------|
| aiAdvice   | 建议文案（1～3 句） |
| aiTone     | `positive` \| `neutral` \| `warning`，决定卡片样式（绿/黄/红） |

- **方案 A（简单）**：AI 只输出一段**自由文本** + 一个 **tone**，后端存 `content` + `tone`，前端直接展示，无需结构化 JSON。
- **方案 B（可扩展）**：要求 AI 输出 JSON，如 `{ "advice": "...", "tone": "positive"|"neutral"|"warning" }`，便于后续扩展（如多条建议、优先级等）。

推荐**方案 A** 先上线，与现有单块展示一致；若后续要拆成多条建议再改为方案 B。

---

## 五、上下文与数据

- **维度**：**用户 ID**（`viewedUserId`）+ **周起始日**（`currentWeekStart`，周一为起）。
- **传给 AI 的数据**（二选一）：
  1. **前端汇总后传入**：StatusPanel 已有 `personalStats`（dailyScores、weeklyLoadScore、energyStatus、activeProjects、weeklyTasks 摘要）。请求时把 `context` 设为 `{ user_id, week_start, daily_scores, weekly_load_score, energy_status, task_summary? }`，后端仅做 prompt 拼接与调用，**无需新 aggregator**。
  2. **后端按 user + week 聚合**：新增 aggregator，根据 `user_id` + `week_start` 查 work_units、time_spans，计算负荷与任务摘要，再交给 AI。与现有 flow_aggregator 类似但按「用户+周」维度。

推荐**方案 1**：前端已有完整指标，传 summary 即可，实现快、不重复算；若希望数据口径完全由后端统一，再做方案 2。

**为支撑人文关怀与项目贴切**，context 中除负荷指标外，应尽量包含：
- **本周涉及的项目名称列表**（如 `active_project_names: ["项目A", "项目B"]`），便于 AI 点名项目、给予「XX 项目压力较大，辛苦了」类安慰。
- **本周任务数、紧急/临近截止任务数**（若有），便于结合交付压力写共情话术。

---

## 六、触发与存储策略

- **不自动刷新**：进入状态面板、切换用户、切换周时**不**自动请求 AI。
- **进入时**：先 **GET 该 user_id + week_start 下已保存的 AI 建议**（若有）；有则展示，无则展示**本地计算的 aiAdvice/aiTone** +「生成 AI 建议」按钮。
- **用户点击「生成 AI 建议」**：调用 **POST 状态建议任务**，后端调用 AI 并返回；可选在返回前**写入 DB**（见下），前端展示并可持续从 DB 读取。
- **存储**（可选）：新建表 `ai_status_advice_results`，字段建议：
  - `id`、`user_id`、`week_start`（date，周一）、`provider`、`model`、`content`（建议文案）、`tone`（positive/neutral/warning）、`usage`、`created_at`
  - 同一 user + week 可多次生成（多条记录），查询时按 `created_at DESC` 取最新一条。
  - 新增 **GET /api/v1/ai/status-advice/results?user_id=&week_start=** 返回该用户该周下已保存结果（列表或最新一条）。

与总资金方案一致：**存库便于多端一致与历史回溯**，推荐实现。

---

## 七、后端实现要点

1. **任务类型**：在 [AITaskType](server/src/modules/ai/schemas.py) 中新增 `STATUS_ADVICE = "status_advice"`。
2. **Prompt（人文关怀优先）**：新增「状态面板建议」专用 system + user prompt，**核心要求**：
   - **角色**：你是关心同事本周工作状态的伙伴，语气温暖、有共情，具备强烈人文关怀。
   - **内容**：根据传入的「用户本周负荷、涉及项目名称、任务与截止压力」先**共情/安慰**（如结合项目名「XX 项目本周压力较大，辛苦了」），再给 1～2 条简短、可执行的建议；避免冷冰冰的「建议尽快和 Lead 同步」式话术。
   - **输出**：1～3 句自然段 + tone（`positive` / `neutral` / `warning`）。若采用自由文本，可要求格式如「第一段为建议文案；第二行单独一个词：positive 或 neutral 或 warning」，便于后端解析 tone。
3. **路由**：TaskRouter 中增加 `status_advice` 分支；**不强制新 aggregator**：context 由前端传入（user_id、week_start、daily_scores、weekly_load_score、energy_status、task_summary 等），直接拼进 prompt。
4. **接口**：
   - **POST /api/v1/ai/tasks/status-advice**：body 同 AITaskRequest，`task_type: "status_advice"`，`context` 含 user_id、week_start、以及前端汇总的指标；成功返回前写入 `ai_status_advice_results`（若建表）；响应体含 `content`、`tone`（解析自 AI 输出或单独字段）。
   - **GET /api/v1/ai/status-advice/results?user_id=&week_start=**：查询已保存结果，返回最新一条或列表。
5. **表与模型**：新建 `StatusAdviceResult`（表名 `ai_status_advice_results`），字段见上；在 main.py 中注册模型以便建表。

---

## 八、前端实现要点

1. **API**（[client/api.ts](client/api.ts)）：
   - `runStatusAdviceTask(params)`：POST /api/v1/ai/tasks/status-advice，params 含 provider、model、context（user_id、week_start、daily_scores、weekly_load_score、energy_status、task_summary 等）。
   - `getStatusAdviceResults(params)`：GET /api/v1/ai/status-advice/results?user_id=xxx&week_start=yyyy-mm-dd，返回该用户该周已保存结果（最新一条或列表）。
2. **StatusPanel**（[client/components/StatusPanel.tsx](client/components/StatusPanel.tsx)）：
   - **状态**：`statusAdviceResults`（列表）、`statusAdviceLoading`、`statusAdviceError`、`statusAdviceGenerating`；可选 `selectedProvider`/`selectedModel`（可与总资金共用 localStorage 或单独 key）。
   - **进入「我」视图或切换用户/周**：根据 `viewedUserId`、`currentWeekStart` 推导 `week_start` 字符串（如 `format(currentWeekStart, "yyyy-MM-dd")`），调用 GET 已保存结果；有则展示最新一条的 `content` + `tone`，无则展示本地 `personalStats.aiAdvice` / `aiTone`。
   - **「生成 AI 建议」按钮**：仅在「我」视图且当前有 personalStats 时显示；点击后调用 runStatusAdviceTask，context 传入 viewedUserId、week_start、以及 **本周涉及的项目名称列表**（`active_project_names`，来自 personalStats.activeProjects）、dailyScores、weeklyLoadScore、energyStatus、task_summary（本周任务数、紧急任务数等），以便 AI 结合项目与压力给出贴切、有人文关怀的文案；成功后更新本地结果列表或直接展示返回的 content/tone。
   - **展示**：卡片数据源优先用 API 返回的 `content` + `tone`，缺省时用 `personalStats.aiAdvice` / `aiTone`；样式与现有一致（tone 映射到 emerald/amber/rose）。

---

## 九、数据流示意

- **打开状态面板 / 切换用户或周**：StatusPanel → GET status-advice/results（user_id, week_start）→ 有则展示最新一条（content + tone），无则展示本地 aiAdvice/aiTone +「生成 AI 建议」按钮。
- **用户点击「生成 AI 建议」**：StatusPanel → POST status-advice（context：user_id, week_start, 前端汇总指标）→ 后端调用 AI → 写入 DB（可选）→ 返回 content、tone → 前端展示。

---

## 十、小结

| 项目       | 说明 |
|------------|------|
| 人文关怀   | 语气温暖、共情；压力大时先安慰（如结合项目名「XX 项目辛苦了」）再给建议；结合本周项目与负荷，让建议贴切、能真正帮到当事人。 |
| 维度       | 用户 ID + 周起始日（周一），按「谁 + 哪一周」生成建议。 |
| 数据来源   | 推荐前端传入 personalStats，且**必须包含本周涉及的项目名称列表**（active_project_names）、负荷与任务摘要，便于 AI 结合项目给关怀。 |
| 输出       | 建议文案（content）+ tone（positive/neutral/warning），单块展示，与现有一致。 |
| 触发       | 不自动刷新；进入时 GET 已保存结果；仅手动「生成 AI 建议」时调用 POST。 |
| 存储       | 可选新建表 ai_status_advice_results（user_id, week_start, content, tone, created_at），便于回溯与多端一致。 |
| 后端 Prompt | 角色为「关心同事的伙伴」；先共情/安慰再建议；结合项目名与压力写贴切、有人情味的文案。 |
| 前端       | context 传入 active_project_names、dailyScores、weeklyLoadScore、energyStatus、task_summary；其余同前。 |

按上述方式即可在状态面板中接入**贴切、有人文关怀**的 AI 建议，并与总资金方案在「不自动刷新、存库、手动生成」策略上保持一致。
