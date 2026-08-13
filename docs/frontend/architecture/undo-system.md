# Undo / Redo 系统

> 决策背景：[ADR-0001](../../adr/0001-undo-mutation-queue.md)（基础架构）
> 性能演进：[ADR-0003](../../adr/0003-optimistic-undo-with-write-queue.md)（乐观更新 + per-task 串行）
> 上手前请先读 ADR 了解为什么是这个形态。

## 一句话

撤销不是"回到过去的状态"，而是"派发一个语义相反的新操作"，走和正向更新同一条**乐观本地补丁 + 后台串行落库**管线。

## 拓扑

```
                ┌──────────────────────────────────┐
                │  useMutationHistory (hook)       │
                │   undoStack / redoStack          │
                │   record / undo / redo (sync!)   │  ← 锁只守 stack pop+push
                │   Ctrl+Z / Ctrl+Y 监听           │     不 await 派发结果
                └────────────┬─────────────────────┘
                             │ record({forward, inverse})
                             │ undo() / redo() 同步派发
                             │
                ┌────────────▼─────────────────────┐
                │   handleUpdateTask               │
                │   - diff 出 forward/inverse      │
                │   - 记录到命令栈                 │
                │   - 派发 forward                 │
                └────────────┬─────────────────────┘
                             │
                ┌────────────▼─────────────────────┐
                │   applyTaskUpdate                │  ← 唯一的写入执行器
                │   ① applyLocalPatch (sync)       │     forward / inverse 都走它
                │   ② enqueueWrite (fire-and-forget)│
                │   ③ .catch → 回滚 snapshot       │
                └────────────┬─────────────────────┘
                             │
                ┌────────────▼─────────────────────┐
                │  writeQueueRef: Map<taskId, P>   │  ← per-task 串行链
                │   保证同一任务的写入按顺序到服务端 │
                └──────────────────────────────────┘
```

## 关键文件

| 文件 | 职责 |
|---|---|
| `client/src/features/flow/hooks/useMutationHistory.ts` | 通用命令栈，不感知任何业务字段；`undo / redo` **同步**返回 |
| `client/src/features/flow/FlowProvider.tsx`             | `applyLocalPatch` / `enqueueWrite` / `applyTaskUpdate` / `handleUpdateTask` |

## API

### `useMutationHistory(options?)`

```ts
const { record, undo, redo, canUndo, canRedo, clear } = useMutationHistory({
  maxStackSize: 50,                    // 可选，默认 50
  onFailure: (err, kind) => {...},     // 可选，inverse / forward 调用失败回调
});
```

### `record(entry)`

```ts
record({
  label: 'task:abc:update',                  // 可选，日志/调试用
  forward: () => applyTaskUpdate(forwardPayload),
  inverse: () => applyTaskUpdate(inversePayload),
});
```

`forward` 必须返回 Promise；`inverse` 同上。Hook 内部维护 `isReplaying` 守卫，所以 `inverse` 内部即使再次调用业务 handler 也不会反向入栈。

### 键盘绑定

Hook `useEffect` 内置全局监听：

| 组合键 | 行为 |
|---|---|
| `Ctrl+Z` / `Cmd+Z`              | undo |
| `Ctrl+Y` / `Ctrl+Shift+Z`       | redo |
| 焦点在 `INPUT` / `TEXTAREA` / `[contenteditable]` | 不拦截，让浏览器原生处理 |

## 乐观更新管线（撤销零延迟的关键）

`applyTaskUpdate(payload)` 三段式：

```ts
1. const snapshot = applyLocalPatch(payload)
   // 同步用字段级 patch 推演本地 state
   // 函数式 setState + 同步刷 ref，保证连续多次 patch 间能读到最新值
   // 返回 pre-patch snapshot 用于失败回滚

2. enqueueWrite(payload.taskId, async () => {
     // 写 workUnit / timeSpan / layoutPref（version 锁）
     // per-taskId 串成 Promise 链，避免同一任务多个写并发抵达服务端造成乱序
   })
   // 不 await; 调用方立即返回，让上层 hook 可以马上处理下一个 Ctrl+Z

3. writePromise.catch((err) => {
     // 服务端写失败 → 把本地 state 回滚到 snapshot
     // console.warn 提示
   })
```

**为什么撤销零延迟**：
- 步骤 1 是同步的 → 调用 `applyTaskUpdate` 一返回，React 已经 setState 完毕，下一帧用户就看到撤销效果
- 步骤 2 是 fire-and-forget → 上层 hook 的 `undo()` 不被阻塞，下一次 Ctrl+Z 可以立即处理
- 步骤 3 是异步兜底 → 失败也不影响用户体感（最多 1-2 秒后状态被纠正）

**为什么 hook 的 undo / redo 是同步函数**：
- 锁只守 stack pop+push 这段同步逻辑
- 不 await 派发结果，否则连按 Ctrl+Z 会因为锁未释放被静默丢弃
- 异步失败通过 `.catch` 回滚 stack（把 entry 从 redoStack 移到 undoStack）

## 如何接入一个新的可撤销操作

以"修改用户备注"为例：

### 1. 写一个统一执行器（forward / inverse 共用）

**关键**：执行器必须遵循"同步本地 patch + 异步服务端写"模式，否则会破坏零延迟语义。

```ts
const applyUserNoteUpdate = useCallback(async (payload: {
  userId: string;
  note: string;
}) => {
  // ① 同步：先本地 patch
  const snapshot = usersRef.current;
  setUsers((prev) => prev.map((u) =>
    u.id === payload.userId ? { ...u, note: payload.note } : u
  ));

  // ② 异步：fire-and-forget 写服务端
  enqueueWrite(payload.userId, async () => {
    await api.users.update(payload.userId, { note: payload.note });
  }).catch((err) => {
    // ③ 失败回滚
    console.warn('[applyUserNoteUpdate] rollback', err);
    setUsers(snapshot);
  });
}, [enqueueWrite]);
```

### 2. 在业务 handler 里 diff + record + dispatch

```ts
const handleUpdateUserNote = useCallback(async (userId: string, newNote: string) => {
  const user = usersRef.current.find(u => u.id === userId);
  if (!user || user.note === newNote) return;

  const forward = { userId, note: newNote };
  const inverse = { userId, note: user.note ?? '' };

  mutationHistory.record({
    label: `user:${userId}:note`,
    forward: () => applyUserNoteUpdate(forward),
    inverse: () => applyUserNoteUpdate(inverse),
  });

  await applyUserNoteUpdate(forward);
}, [applyUserNoteUpdate, mutationHistory]);
```

### 3. 不需要做的事

- 不需要写 keydown 监听（hook 已绑全局）
- 不需要写重入锁（hook 内部有 `isReplaying`）
- 不需要写 redo 逻辑（命令栈对称）
- 不需要担心后台刷新冲突（撤销就是一次新的服务端写）
- 不需要写 `getAll()` 对账（已弃用此模式，最终一致性交给 `silentRefresh / visibilitychange`）

## 边界与陷阱

### 删除操作目前不支持撤销

实现成本高（需要存被删实体的完整 payload 含关联）。调用方应在删除前提示"删除不可撤销"。

### 失败语义（两层）

**第一层（hook 层）**：`undo()` 同步派发 `inverse()`，立即把 entry 推到 redoStack。如果 `inverse()` 同步抛错 / 返回的 Promise rejected：
- 异步 `.catch` 里把 entry 从 redoStack 移除，重新推回 undoStack
- 触发 `onFailure(err, 'undo')`
- **不会**自动重试 → 业务侧若需要 toast，挂在 `onFailure` 里

**第二层（applyTaskUpdate 层）**：服务端写入失败时：
- 把本地 state 回滚到 pre-patch snapshot（用户看到的现象：视觉撤销后 1-2 秒被弹回原状）
- `console.warn` 提示
- Promise 抛错给到 hook 的第一层处理

### 历史不持久化

刷新页面后 `undoStack / redoStack` 清空。当前需求下可接受；若未来要持久化，注意 `inverse` 闭包内引用的服务端 id 在跨刷新后可能已失效，需要重新解析。

### 新操作清空 redoStack

符合 IDE / 编辑器的直觉：撤销后做了新操作，redo 历史失效。如果业务上希望保留分支历史，需要改 hook（不推荐）。

### 焦点判断的边界

`useMutationHistory` 不拦截 `input/textarea/contenteditable` 焦点下的 Ctrl+Z。如果未来有自定义的"伪 input"（如 div 带 `role=textbox`），需要在 hook 的 `isEditableTargetFocused` 里补判断。

## 调试

打开浏览器 DevTools Console：

```js
// 在 React DevTools 里找到 FlowProvider 的 mutationHistory 引用
// 或临时在代码里 window.__mutationHistory = mutationHistory（仅 dev 时）

window.__mutationHistory.canUndo();   // 当前能否撤销
window.__mutationHistory.canRedo();   // 当前能否重做
```

失败的 inverse 会在 `console.warn` 输出，关键字 `[mutationHistory]`。
