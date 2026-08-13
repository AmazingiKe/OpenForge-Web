# ADR-0004: Timeline 拖动性能优化策略

- 日期: 2026-05-20
- 状态: Accepted
- 决策人: 阿皓

## Context

Timeline 拖动出现"一抽一抽"周期性卡顿，影响主要交互。深度排查后定位三个主因：

### 主因 ①：被拖那行的所有 TaskBar 每帧重渲染

`TimelineTaskBar` 的 `arePropsEqual` 有这条：

```ts
if (prev.currentDragX !== next.currentDragX) return false;
```

注释说"只有被拖动的那条才依赖 → 其它条数值相同（通常 0）天然 skip"——错误。父行（TimelineRow）被拖时所有子 TaskBar 都收到新的 `currentDragX` 值，memo 全部 bail，整行 5-10 个 bar 每帧重渲。

### 主因 ②：emitDragDebug payload 每帧构建

`emitDragDebugWithRef` 的 throttle 判断在函数**内部**。每帧调用方都要构建：
- 大对象字面量
- 2 次 `toISOString` 调用（`frozenRenderStartDateRef`、`renderStartDate`）

throttle 之后只 12.5fps 真正写入，但 payload 构建每帧都跑，纯浪费分配。

### 主因 ③：`setDraggingTaskId` 每帧重复 dispatch

```ts
if (deltaX > 3 || deltaY > 3) {
  setDraggingTaskId(draggingIdRef.current);  // 每帧调
}
```

React 18 `Object.is` bailout 接住了，但 dispatch 链路本身仍要走一遍调度。同样的问题在 `setResizingTaskId / setResizingLeftTaskId`。

## Decision

三处分别治：

### ① TaskBar memo 加交互守卫

```ts
const dragMoved =
  prev.currentDragX !== next.currentDragX || prev.currentDragY !== next.currentDragY;
if (dragMoved && (next.isDragging || prev.isDragging)) return false;

const resizeMoved = prev.currentDragX !== next.currentDragX;
if (resizeMoved && (next.isResizing || prev.isResizing
                 || next.isResizingLeft || prev.isResizingLeft)) return false;
```

只有真正在交互的那一条才因为 `currentDragX/Y` 变化重渲。同行兄弟 bar 不参与。

### ② emitDragDebug 短路前置

`debug.ts` 暴露 `shouldEmitDragDebug(lastTsRef, force)` 让调用方先判断 throttle，throttled 帧整段跳过 payload 构建：

```ts
if (shouldEmitDragDebugWithRef()) {
  emitDragDebugWithRef('drag_move', { ...大对象 });
}
```

### ③ setDraggingTaskId 加 first-time 守卫

```ts
if (deltaX > 3 || deltaY > 3) {
  if (!interactionStartRef.current.hasMoved) {
    interactionStartRef.current.hasMoved = true;
    ignoreClickRef.current = true;
    setDraggingTaskId(draggingIdRef.current);
  }
}
```

只在首次跨阈值时 dispatch 一次。`hasMoved` flag 原本就在，本次只是把守卫范围扩大。

## Consequences

### 正面
- 单帧重渲染数从"整行 5-10 个 TaskBar"降到"仅被拖那一条"
- payload 分配从每帧 60+ 次降到 12.5 次（throttle = 80ms）
- setState dispatch 从每帧 1 次降到整次拖动 1 次

### 负面
- TaskBar memo 比较逻辑更复杂；新增"在交互"判断必须同时考虑 prev / next 两边（任一为真就要重渲，否则末尾静止帧渲染落不下来）
- 三个改动彼此独立，但都依附于"`hasMoved` flag、isDragging prop、debug throttle"这些隐式契约——未来如果有人改其中一处，要确保不破坏对应的优化前提

### 中性
- 真正治本的是 ①，② 和 ③ 是边际收益
- 后续若仍有卡顿，下一步看「`setDragTooltip` 每帧新对象」和「autoScroll 触发 forced layout」（见诊断备忘录第 ②、③ 项）

## Alternatives considered

### 把 `currentDragX/Y` 从 React state 改成 ref + DOM 直接改 transform
完全绕过 React 渲染管线，把拖动视觉变成纯 DOM 操作。
**放弃理由**：改造面广（TaskBar / TimelineRow / Timeline 三层都要改），且现有 memo 架构已经能挡住绝大多数无效重渲。投入产出不划算。先把现有 memo 做对，看是否够。

### 用 `transform: translate3d` + CSS will-change 让 GPU 接管
对单条 TaskBar 的视觉位移用 GPU 合成层渲染，跳过 layout / paint。
**放弃理由**：现有实现已经在用 `translateX(...)`，浏览器多半已经走 GPU 路径；问题不在渲染层，而在 JS 一帧做太多事。

### 引入 react-window / 虚拟滚动
只渲染可视范围内的行，从根上减少要 memo 的 row 数量。
**放弃理由**：当前 73 行规模下 memo 已经够用，不值得引入虚拟滚动复杂度。等单页几百行再考虑。

## 监控信号（决定下一步动作的触发条件）

下面任一信号出现 → 进入下一轮优化（`setDragTooltip` / autoScroll forced layout）：

- 拖动平均 fps < 50（用 Chrome DevTools Performance 录）
- 用户口头反馈"还是卡"
- React Profiler 显示单次拖动 commit 数 > 60（5 秒内）

## 相关代码

- `client/src/features/flow/components/timeline/TimelineTaskBar.tsx`（`arePropsEqual`）
- `client/src/features/flow/components/timeline/debug.ts`（`shouldEmitDragDebug`）
- `client/src/features/flow/components/Timeline.tsx`（drag_move 短路 + hasMoved 守卫）
- 提交：`f12c447`
