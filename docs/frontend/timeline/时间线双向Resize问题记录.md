# 时间线双向Resize问题记录

## 文档信息
- **日期**: 2026-02-13
- **涉及组件**: flow/timeline
- **状态**: 已确定

## 背景

实现时间条双向 Resize 功能时遇到三个核心问题，导致拖动体验异常。

## 问题与解决方案

### 问题1：拖动左侧手柄无实时反馈

**现象**：拖动左侧手柄时任务条不跟随鼠标，松手后才更新。

**原因**：`TimelineRow` 使用 `React.memo` 优化，但比较函数 `areTimelineRowPropsEqual` 未检查 `resizingLeftTaskId` 变化。

**解决**：

```typescript
// TimelineRow.tsx - areTimelineRowPropsEqual 函数
if (prev.resizingLeftTaskId !== next.resizingLeftTaskId) {
  const prevIncludes = rowContainsTaskById(prev.row, prev.resizingLeftTaskId);
  const nextIncludes = rowContainsTaskById(next.row, next.resizingLeftTaskId);
  if (prevIncludes || nextIncludes) return false;
}

const resizeLeftInThisRow = rowContainsTaskById(next.row, next.resizingLeftTaskId) ||
                            rowContainsTaskById(prev.row, prev.resizingLeftTaskId);
if (resizeLeftInThisRow && prev.currentDragX !== next.currentDragX) {
  return false;
}
```

### 问题2：右侧手柄微动

**现象**：拖动左侧手柄时，右侧手柄（结束时间）会轻微移动。

**原因**：`scale(1.02)` 变换 + `transformOrigin: 'left center'` 导致缩放时右侧边缘位移。

**解决**：

```typescript
// TimelineTaskBar.tsx
const transformOrigin = isResizingLeft ? 'right center' : 'left center';

// 应用到 style
style={{
  transform: `translate3d(${displayLeft}px, ${displayTop}px, 0) scale(${isInteracting ? 1.02 : 1})`,
  transformOrigin,
  // ...
}}
```

### 问题3：异常时间段跟随移动

**现象**：拖动左侧手柄时，右侧红色斜纹区域（异常时间段）会移动。

**原因**：左侧 resize 改变 `totalWidth` 后重算 `actualWidth = totalWidth - abnormalWidth`，导致 `actualWidth` 变化。

**解决**：

```typescript
// TimelineRow.tsx
if (isResizingLeft) {
  const deltaX = currentDragX;
  const minW = colWidth * 0.5;
  // 只改变 actualWidth，保持 abnormalWidth 不变
  const newActualW = Math.max(minW, actualWidth - deltaX);
  actualWidth = newActualW;
  totalWidth = actualWidth + abnormalWidth;
}
```

## 核心实现

### 状态管理

```typescript
// Timeline.tsx
const [resizingLeftTaskId, setResizingLeftTaskId] = useState<string | null>(null);
const resizingLeftIdRef = useRef<string | null>(null);
```

### 位置计算

```typescript
// TimelineTaskBar.tsx
const displayLeft = left + (isDragging ? currentDragX : 0) + (isResizingLeft ? currentDragX : 0);
```

### 半天精度

```typescript
// 吸附逻辑
const snappedDeltaDays = Math.round(moveDeltaX / (colWidth * 0.5)) * 0.5;

// 时间计算
const newStartDate = addHours(interactionStartRef.current.initialDate, deltaDays * 24);

// 最小时长
const minW = colWidth * 0.5;
```

## 注意事项

- React.memo 比较函数必须包含所有相关 props
- CSS transform 的 transformOrigin 会影响缩放后的位置
- 左侧 resize 时保持异常时间段不变，只改变正常时间段
- 使用 `addHours` 而非 `addDays` 支持半天精度

## 相关文件

- [Timeline.tsx](../../client/src/features/flow/components/Timeline.tsx) - 状态管理
- [TimelineRow.tsx](../../client/src/features/flow/components/timeline/TimelineRow.tsx) - 渲染逻辑
- [TimelineTaskBar.tsx](../../client/src/features/flow/components/timeline/TimelineTaskBar.tsx) - 视觉反馈
