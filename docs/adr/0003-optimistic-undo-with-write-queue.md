# ADR-0003: 撤销改为乐观本地补丁 + per-task 写入串行

- 日期: 2026-05-20
- 状态: Accepted
- 决策人: 阿皓

## Context

[ADR-0001](0001-undo-mutation-queue.md) 落地后撤销架构正确了（不再有"弹回旧数据"、"snapshot 失效"等老问题），但用户体感仍然有两个新症状：

### 症状 A：撤销视觉延迟 120-220ms

`applyTaskUpdate` 串行 await 多个服务端调用才 setState：

```
撤销开始
 ├─ await api.workUnits.update          ~30-50ms
 ├─ await api.timelineLayoutPrefs.get   ~20-40ms
 ├─ await api.timelineLayoutPrefs.update ~30-50ms
 ├─ await api.workUnits.getAll          ~40-80ms
 │       setWorkUnitViews(...)          ← 视觉在这才更新
 └─ await api.timelineLayoutPrefs.getAll ~30-50ms
```

正向拖动看着不卡是因为 Timeline 自带 `optimisticTasks` 乐观层；撤销没沾光，纯走悲观路径。

### 症状 B：连按 Ctrl+Z 多次只生效一次（"撤销失灵"）

`useMutationHistory.undo` 是 `async`，内部 `await entry.inverse()`，把 `isReplayingRef` 锁握到所有服务端写完（~100-200ms）。期间用户的下一次 Ctrl+Z 进入 → `if (isReplayingRef.current) return` 静默丢弃。

### 根因

架构层面"撤销"和"正向"做成了不对称——一个乐观一个悲观。

## Decision

把撤销也接入乐观更新管线，让"撤销和正向"在视觉延迟上对称。具体三件事：

### 1. `applyTaskUpdate` 拆为"同步本地补丁 + 异步服务端写"

```
applyTaskUpdate(payload):
  ① snapshot = applyLocalPatch(payload)    // 同步 setState，视觉立即到位
  ② enqueueWrite(taskId, () => writes)     // 后台 fire-and-forget
  ③ writePromise.catch(() => rollback to snapshot)  // 失败兜底
```

`applyLocalPatch` 用字段级 patch 推演本地 state；用**函数式 setState + 同步更新 ref** 保证连续多次 patch 间能读到上一次的最新值（否则连按 Ctrl+Z 会让第二次读到旧 state）。

### 2. 引入 `enqueueWrite(taskId, fn)`：per-taskId 串行写入队列

用 `Map<taskId, Promise>` 把同一任务的写入串成链，避免快速连击时多个写并发抵达服务端造成乱序最终被 silentRefresh 弹回。

```ts
const enqueueWrite = (taskId, fn) => {
  const prev = writeQueueRef.current.get(taskId) ?? Promise.resolve();
  const next = prev.then(fn, fn);  // 不管 prev 成败都跑 fn
  writeQueueRef.current.set(taskId, next);
  next.finally(() => {
    if (writeQueueRef.current.get(taskId) === next) {
      writeQueueRef.current.delete(taskId);
    }
  });
  return next;
};
```

### 3. `useMutationHistory.undo / redo` 改同步

锁只守同步关键区（stack pop + push），不 await 派发的 Promise；异步失败通过 `.catch` 把 entry 从 redoStack 还回 undoStack。

```ts
const undo = () => {            // 注意：不是 async
  if (isReplayingRef.current) return;
  const entry = undoStackRef.current.pop();
  if (!entry) return;
  isReplayingRef.current = true;
  redoStackRef.current.push(entry);            // 立即推
  const p = Promise.resolve(entry.inverse());  // 不 await
  isReplayingRef.current = false;              // 立即解锁
  p.catch(() => rollbackStacks());
};
```

## Consequences

### 正面
- 撤销视觉延迟 ~200ms → ~0ms
- 连按 Ctrl+Z 不再被锁吞掉，每次按键都立即生效
- 服务端写入串行化，多次快速撤销不会因乱序导致最终对账弹回
- 删去了原 `applyTaskUpdate` 末尾的 `getAll() / setWorkUnitViews(updated)` 阻塞对账，靠已有的 `silentRefresh / visibilitychange` 做最终一致性

### 负面
- `applyLocalPatch` 需要业务侧手写"如何把字段级 patch 落到本地 state"，每加一种可撤销字段要同步补
- 写入失败时本地 state 与服务端会出现短暂不一致（1-2 秒后通过 silentRefresh 或自动 rollback 收敛）
- 函数式 setState + 同步刷 ref 是 React 反模式（绕过了"渲染后才同步 ref"的设计），有未来踩坑可能；暂时是治"快速连击 stale ref"的最快方案

### 中性
- 这是 [ADR-0002](0002-api-evolution-roadmap.md) Phase 2.3"乐观撤销"的小号版实现——没用 React Query useMutation，但实现了同样的"乐观本地 + 异步落库 + 失败回滚"语义
- 未来接 React Query 时，`applyLocalPatch` 可直接对应 `onMutate`，`enqueueWrite` 可被 mutationCache 替代

## Alternatives considered

### 并行化 API 调用（治标，不治本）
把串行的 4 个 await 改成 `Promise.all`，能砍 50-80ms。
**放弃理由**：根因不在并发数，而在"等服务端才视觉"。即使全并行，视觉延迟仍有 ~100ms。

### 后端引入 transaction endpoint（ADR-0002 Phase 1.1）
一次 HTTP 把多个写打包，砍掉网络往返。
**放弃理由**：需要后端配合，工程量大，且仍是悲观模型。先在前端做完乐观再决定要不要做。

### 不动 `applyTaskUpdate`，只改 hook 让锁尽快释放
单独改 hook 可以解决症状 B（按多次失灵），但症状 A（视觉延迟）仍在——视觉锁定在第一次撤销前的位置，按多次只是"快速堆积请求"，视觉感受没改善。
**放弃理由**：必须配合 `applyLocalPatch` 才能让用户看到每次按键的瞬时反馈。

## 关于函数式 setState + 同步刷 ref 的注意事项

`applyLocalPatch` 内部：

```ts
setWorkUnitViews((prev) => {
  const next = computeNext(prev, payload);
  workUnitViewsRef.current = next;  // ← 同步刷 ref
  return next;
});
```

普通做法是在 FlowProvider 顶层 `const workUnitViewsRef = useRef(workUnitViews); workUnitViewsRef.current = workUnitViews;`——但这只在 React 渲染后才同步。微秒级连按 Ctrl+Z 时，两次 applyLocalPatch 可能在同一渲染周期内调用，第二次会读到老的 ref。

这里在 functional setState 内部直接刷 ref，**主动绕过 React 的"渲染后才同步"约定**。这种做法仅在 ref 的语义就是"业务最新值"且没有跨 React 调度边界的读者时安全；如果引入 React 18 concurrent rendering、Suspense 中断等，要小心 ref 被读到不一致的中间态。

监控信号：如果 React DevTools Profiler 显示 commit 数与 setState 数不一致，或控制台出现 `current is null` / shape 不匹配的 warn，先怀疑这里。

## 相关代码

- 命令栈 hook：`client/src/features/flow/hooks/useMutationHistory.ts`
- 写入执行 + 本地补丁：`client/src/features/flow/FlowProvider.tsx`（`applyLocalPatch / enqueueWrite / applyTaskUpdate`）
- 提交：`8410b3c`
