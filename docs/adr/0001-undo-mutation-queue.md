# ADR-0001: Undo 系统采用 Mutation Queue

- 日期: 2026-05-20
- 状态: Accepted
- 决策人: 阿皓

## Context

旧撤销系统基于"全 state 快照"模式：每次操作前用 `JSON.parse(JSON.stringify(...))` 深拷贝整棵 React state，撤销时整体 `setState` 还原 + 串行调反向 API。运行半年后暴露三类不可修复的症状：

1. **Ctrl+Z 有时无反应**：keydown 监听器不处理重入；长按重复触发并发 undo，互相覆盖版本号；焦点在表单 input 时与浏览器原生撤销行为冲突。
2. **撤销有延迟然后瞬移**：Timeline 自有 `optimisticTasks` + `pendingOptimisticRef` 计数器系统；撤销只改 FlowProvider 的 `workUnitViews`，不参与计数器，导致视觉锁定，等下次刷新才"瞬移"过去。
3. **撤销后弹回旧数据**：FlowProvider 有三个后台刷新源（定时 `silentRefresh` / `visibilitychange` / `useEffect [workUnitViews]`）。撤销刚把本地 setState 回 A，刷新拉到服务端 C 直接覆盖，撤销失效。

更深层原因：**撤销路径完全绕开常规更新管线**，与并发的服务端拉取必然打架。"两条不同的写路径维护同一份 state"是架构错配。

补丁多次失败：用 ref 替代闭包 deps 解决了"多步撤销失效"，加重入锁解决了"长按竞态"，但延迟、弹回、视觉不同步等问题无法在 snapshot 模型下根治。

## Decision

放弃 snapshot 模式，采用 **Optimistic Mutation Queue** 模式：

- 每次可撤销操作入栈一对 `(forward, inverse)` 闭包，而非完整 state 快照
- 撤销 = 出栈 → 派发 `inverse` 闭包，**走和正向操作完全一致的更新管线**（同一个 `applyTaskUpdate` 执行器）
- 重做对称：把 entry 入 redoStack，弹出后派发 `forward`
- 通用栈抽到 `useMutationHistory` hook，不感知任何业务字段；业务侧只负责构造 `forward / inverse` 两个闭包

## Consequences

### 正面
- 撤销和普通操作共享同一条 React state 同步路径，视觉表现一致，不再"瞬移"
- 不再 setState 历史状态；后台刷新拉到的服务端数据就是已撤销后的新真相，"弹回"消失
- 命令栈天然支持 redo，加成本极低
- 内存占用从"全 state 深拷贝 × N 步"降到"两个闭包引用 × N 步"
- 业务侧只描述操作的领域意图（forward / inverse），与具体 API/state 解耦

### 负面
- 每个可撤销操作需要业务侧主动构造 `forward / inverse` 两份 payload；新增可撤销字段需要在两处对应补齐
- 删除类操作的逆向需要存被删实体的完整 payload（含关联），实现成本较高 → **首期决定不支持撤销删除**，由调用方弹 toast 提示
- 失败处理需要业务感知：inverse 调用失败时把 entry 还回 undoStack，但不会自动重试

### 中性
- `applyTaskUpdate` 抽出独立函数后，handleUpdateTask 不再承担 API + state 同步职责，仅做 diff 与历史记录
- Ctrl+Y / Ctrl+Shift+Z 重做绑定与 input 焦点判断并入 hook，全局生效
- 后续若引入 React Query useMutation，只需替换 `applyTaskUpdate` 内部，命令栈结构不变

## Alternatives considered

### A. Snapshot 改良版（继续打补丁）
保留全 state 快照，但用 Map 而非整树深拷贝，撤销时同时 reset Timeline optimistic。
**放弃理由**：依然是两条不同的更新管线，与并发刷新打架的根本问题没解决。属于屎山续命。

### B. Command / Inverse Command（经典命令模式）
每个 mutation 配对 `(do, undo)`，undo 时直接执行 inverse 操作。
**放弃理由**：与方案 C 几乎等价，只是没有把"撤销走同一条管线"这一点明确建模，仍可能各自实现路径，长期维护变形风险较大。方案 C 是它的更严格版。

### D. CRDT / 服务端事件溯源
后端持久化操作日志，undo 发 compensate 事件，多端一致。
**放弃理由**：单人内网环境不需要多端一致；后端要大改不划算。

## 落地范围（首期）

- ✅ Timeline 拖拽 / 任务编辑
- 🟡 其他 handler（项目 / 团队 / 财务 / 外包）暂不接入；这些 handler 中原有的 `saveToHistory()` 调用本来就是空快照、对撤销无效，本次一并清除避免误导

## 相关代码

- 命令栈 hook：`client/src/features/flow/hooks/useMutationHistory.ts`
- 接入点：`client/src/features/flow/FlowProvider.tsx`（`applyTaskUpdate` / `handleUpdateTask`）
- 提交：`ce5933b`
