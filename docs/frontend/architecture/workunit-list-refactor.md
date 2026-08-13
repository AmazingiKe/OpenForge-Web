# WorkUnitList 拆解（God Component → hooks + 子组件）

> 状态：已落地（develop）。commit：`3c2a979` → `be7aff3` → `8ddc96c` → `b6b3458`
> 原则：纯机械抽离、**不改行为**；逻辑进 hook、UI 进组件，主组件只做编排。

## 一句话

`WorkUnitList.tsx` 从 **2354 行** 的六职责 God Component（状态 / 数据派生 / 框选 / 表单 CRUD / 批量操作 / 多层渲染）收敛到 **810 行**，职责下沉到 **6 个 hooks + 11 个子组件**，主组件只剩「组合 hooks + 编排子组件 + Dialog 编排」。

## 拓扑

```
                        WorkUnitList.tsx (810 行 · 编排层)
                        持有共享态：selectedTaskIds / activeMenu /
                        editingStatus / dialog 开关 / editingTaskId
   ┌───────────────────────────┬───────────────────────────────────┐
   │  hooks（逻辑）             │  components（UI）                 │
   ├───────────────────────────┼───────────────────────────────────┤
   │ useBoxSelection           │ 顶层壳：                          │
   │   框选 rAF + 行坐标缓存    │   CategoryTabs                    │
   │ useCollapseState          │   FilterToolbar                   │
   │   分组/容器/项目折叠       │   BatchActionBar                  │
   │ useWorkKinds              │ 列表渲染：                        │
   │   工种派生 + 默认选择      │   ProjectGroupSection             │
   │ useDisplayTasks           │     └ SubCategoryGroupCard        │
   │   过滤/搜索/排序/分组/汇总 │         ├ SortHeader              │
   │ useBatchActions           │         └ CodeContainerGroup      │
   │   批量改状态/字段/删除     │             └ TaskRow             │
   │ useTaskForm               │ 浮层（Portal）：                  │
   │   新建走机制层/编辑走增量  │   TaskContextMenu                 │
   │                           │   StatusInlinePopover             │
   │                           │   SelectionBox                    │
   └───────────────────────────┴───────────────────────────────────┘
            ↑ 主组件透传 props / setter，hook 输出回灌渲染
```

## 关键文件

### Hooks（`QuotationList/hooks/`）

| 文件 | 职责 | 关键入参 |
|---|---|---|
| `useBoxSelection.ts` | 框选全套：rAF 节流、行坐标缓存、Ctrl 取消、`isSelecting`/`selectionBox` | `currentCategory`、`selectedTaskIds`、`setSelectedTaskIds` |
| `useCollapseState.ts` | 三个折叠 Set + toggle + 首次入场默认折叠 + Production 一键折叠 | `displayTasks`、`currentCategory`、`isAllProjectsView` |
| `useWorkKinds.ts` | `workKindsForNewRow` / `defaultWorkKindIdForNewRow` / `workKindDisplayNameByKey` | `currentCategory`、`workKindCategories` |
| `useDisplayTasks.ts` | 派生层：`projectById`/`resourceById`、搜索(拼音)、排序、`displayTasks`、`groupedTasks`、`projectGroupedTasks`、`totals` | `workUnitViews`、`getTaskCost`、`getStatusCategory` 等 |
| `useBatchActions.ts` | 批量改状态 / 单字段批改 / 多字段批量编辑 / 批量删除；拥有批量数据态 | `selectedTaskIds`、`displayTasks`、`onUpdateWorkUnit`、dialog setter |
| `useTaskForm.ts` | 新建走 `runTaskCreate` 机制层、编辑走 `onUpdateWorkUnit` 增量；拥有 `newShot`/`formErrors` | 表单依赖 + `onAddWorkUnit`/`onUpdateWorkUnit` + dialog setter |

### Components（`QuotationList/components/`）

| 文件 | 职责 |
|---|---|
| `TaskRow.tsx` | 单行任务渲染（含行内负责人/排期/状态编辑入口） |
| `CodeContainerGroup.tsx` | Production 按 code 容器化分组 |
| `SubCategoryGroupCard.tsx` | 业务子类分组卡（Header + 表格 + `SortHeader`） |
| `ProjectGroupSection.tsx` | 「所有项目」视图的项目级分组段 |
| `SortHeader.tsx` | 可排序表头单元格（三态） |
| `SelectionBox.tsx` | 框选矩形 |
| `TaskContextMenu.tsx` | 行级「更多」菜单（Portal） |
| `StatusInlinePopover.tsx` | 行内状态编辑浮层（Portal） |
| `CategoryTabs.tsx` | 顶部分类 Tab |
| `FilterToolbar.tsx` | 搜索 + 环节快筛 + 一键折叠 + 刷新 + 批量新建 + 新建 |
| `BatchActionBar.tsx` | 底部浮动批量操作条 |

## 关键设计决策

- **机制 vs 策略分离**：子组件只提供「能力」，业务规则由主组件 prop 注入。例：`FilterToolbar` 的「新建」按钮不碰表单内部，主组件把 `handleOpenCreateModal` 作 `onCreateNew` 注入。
- **dialog 开关留主组件，数据态进 hook**：`isBatchEditOpen`/`showBatchDeleteConfirm`/`isCreateModalOpen` 等开关被 effect/render 多处用，留主组件持有、setter 注入 hook；`batchUpdates`/`newShot` 等数据态归 hook。
- **四类任务弹窗映射消重**：Production/Internal/Extra/Outsource 四弹窗共享 `TaskFormDialogPropsBase`，原各写一段 `currentCategory` 守卫 + 17 个相同 props（~80 行重复）→ 收敛为 `TASK_DIALOG_BY_CATEGORY` 映射 + 单一 `<TaskDialog>`。
- **`selectedTaskIds` 不抽 hook**：被框选 / 批量 / 渲染三方共用，留主组件作核心态最简单（强抽会制造跨 hook 同步坑）。
- **`as any` 清理**：`(detail as any).type === 'X'` → 现成类型守卫 `isProductionDetail/isInternalDetail/isExtraDetail`（守卫体即 `detail && detail.type === 'X'`，逐字等价）；`CATEGORY_CONFIG.icon: any` → `LucideIcon`。
- **唯一保留的 `: any`**：`useDisplayTasks` sort 比较器的 `let valA/valB: any` —— 跨字段混合 string/number，`<` 比较需要，强行展开成 typeof 分支会改 tie-break 行为，刻意保留并注释。

## 验收

- `cd client && npx tsc --noEmit` → 0 错
- `npm run build` → 通过
- 手动回归 `/flow/work-units`：四 tab 切换 / 搜索（拼音）/ 排序三态 / 框选（含 Ctrl 取消）/ 分组·容器·项目折叠 + 一键折叠 / 单·批量改状态 / 批量编辑·删除 / 各类型新建·编辑 / 排期单元格增删段 / 刷新 —— 行为与拆分前一致。

## 后续

- 进一步收敛到 < 300 行需抽 `useTaskSelection` + 把 `onCategoryTabClick` 进 hook，但二者与共享态深度耦合，收益/风险比低，暂缓。
