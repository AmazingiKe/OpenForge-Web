# MultiSelectDialog - 树形数据乱序与显示截断

> **日期**: 2026-03-11
> **涉及组件**: `client/src/shared/components/MultiSelectDialog.tsx`
> **关联调用方**: `DebugPanel.tsx`、`ProductionTaskDialog.tsx`
> **状态**: 已修复

---

## 问题描述

Debug 页面打开「通用多选弹窗」后，Pipeline Steps 数据全部显示，但顺序完全错乱——子节点出现在父节点之前，树形连接线（贝塞尔曲线）错位，视觉上误以为数据缺失或结构损坏。

实际数据库有 35 条记录，弹窗也渲染了 35 条，但呈现如下混乱结构：

```
概念设计 (CONCEPT)         ← 根节点 ✓
角色动画 (ANIMATION_ANIM)  ← 本应在 ANIMATION 下，跑到这里 ✗
解算 (SIMULATION)          ← 根节点 ✓
...（第 32 位才出现 ANIMATION 根节点）
```

---

## 根因分析

### 1. 主因：树形数据未排序（乱序）

API 返回的是按数据库插入时间排列的**扁平无序列表**，不保证父节点在子节点前出现。

`MultiSelectDialog` 的 `isFirstChild` / `isLastChild` 判断逻辑**隐含前提**：子节点在数组中紧跟父节点之后。原始数据破坏了这个前提：

```typescript
// 判断逻辑依赖相邻关系，与实际父子关系无关
const isFirstChild = isChild && (!prevItem || prevItem.isGroup || !prevItem.parentId);
const isLastChild  = isChild && (!nextItem || nextItem.isGroup || !nextItem.parentId);
```

### 2. 次因：高度限制太小

`max-h-[60vh]` ≈ 648px（1080p 屏），35 条 × 约 40px = 1400px，只能显示不到一半，且无明显滚动提示，用户误认为数据缺失。

### 3. 附：搜索时父分组丢失

搜索过滤只匹配 `name` / `code`，父分组节点不匹配时被过滤掉，但其子项依然显示（带树形缩进），造成「孤立子项」。

### 4. 附：固定区域被 flex 压缩

Header / SearchBar / Stats / Footer 未设 `shrink-0`，内容列表过长时这些固定区域会被 flex 压缩变形。

---

## 解决方案

### 核心修复：新增 `toTreeOrder()` 排序函数

在渲染前将扁平列表重排为树形顺序：根节点按 `sort` 升序，子节点紧跟父节点后、同样按 `sort` 升序。

```typescript
function toTreeOrder(items: MultiSelectItem[]): MultiSelectItem[] {
  const bySort = (a: MultiSelectItem, b: MultiSelectItem) =>
    (a.sort ?? 9999) - (b.sort ?? 9999);

  const roots = items.filter((i) => !i.parentId).sort(bySort);
  const childrenByParent = new Map<string, MultiSelectItem[]>();
  for (const item of items) {
    if (item.parentId) {
      const list = childrenByParent.get(item.parentId) ?? [];
      list.push(item);
      childrenByParent.set(item.parentId, list);
    }
  }
  for (const list of childrenByParent.values()) list.sort(bySort);

  const result: MultiSelectItem[] = [];
  for (const root of roots) {
    result.push(root);
    result.push(...(childrenByParent.get(root.id) ?? []));
  }
  return result;
}
```

在 `filteredItems` useMemo 之前先做排序：

```typescript
const sortedItems = useMemo(() => toTreeOrder(items), [items]);
// 后续所有过滤逻辑基于 sortedItems，而非原始 items
```

### 其他修复项

| 问题 | 修复 |
|------|------|
| 高度截断 | `max-h-[60vh]` → `max-h-[85vh]` |
| 搜索断层 | 过滤时保留匹配子项的父分组 |
| flex 压缩 | Header / SearchBar / Stats / Footer 加 `shrink-0` |
| 接口字段缺失 | `MultiSelectItem` 加 `sort?: number` |

---

## 调用方注意事项

凡是将 `PipelineStep[]` 映射为 `MultiSelectItem[]` 的地方，**必须传 `sort` 字段**，否则所有 sort 为 undefined，全部视为同优先级，排序退化为堆叠到末尾。

```typescript
// ✅ 正确
setPipelineSteps(data.map((step) => ({
  id: step.id,
  name: step.name,
  code: step.code,
  isGroup: step.isGroup,
  parentId: step.parentId,
  color: step.color,
  isActive: step.isActive,
  sort: step.sort,   // ← 必须传
})));
```

已修复文件：
- `client/src/features/flow/components/DebugPanel.tsx`
- `client/src/features/flow/components/QuotationList/dialogs/ProductionTaskDialog.tsx`
