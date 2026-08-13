# 写失败静默成功与物理删 link 修复（高优先暗病 1/2/3）

> **报告日期**: 2026-06-12
> **问题组件**: `client/src/features/flow/FlowProvider.tsx`, `server/forge_server/api/v1/flow/work_units.py`
> **问题等级**: 高（暗病，本次主动修复，非事故触发）
> **状态**: 已修复，待回归验证
> **关联文档**: 《软删段幽灵复活与撤销误触问题》第五节暗病清单 #1/#2/#3、ADR-0001/0003（撤销命令栈）、ADR-0009（多段投影）

---

## 一、背景

幽灵时间条事故（commit `9da362a`）排查时登记了 10 项暗病，其中 🔴 高优先 3 项：

1. `applyTaskUpdate` 不 await `writePromise`，写失败被吞，所有调用方永远"成功"
2. 写失败回滚是整库快照恢复，会抹掉并发乐观补丁
3. `update_work_unit` 带 `time_spans` 时物理删除全部 link 再重建

本次按原文档修复建议落地，三项一并修复。

## 二、修复内容

### 暗病 #1：写失败真实传播（前端）

`FlowProvider.tsx` `applyTaskUpdate`：

- 末段改为 `await writePromise`，失败 catch 中执行回滚 + 对账后 **重新 throw**
- 乐观补丁在 await 之前已同步生效，await 不阻塞视觉反馈；`useMutationHistory` 的锁也只守同步区，连按 Ctrl+Z 不受影响
- 失败传播后真实生效的既有兜底：
  - 裁剪节假日的 `done[]` 部分失败回滚 + 「裁剪部分失败（已完成 N 步）」toast
  - undo/redo 重放失败时 `useMutationHistory` 的 `p.catch` 栈回滚 + 「撤销/重做落库失败」toast
- 5 个直呼调用点补 try/catch + 中文报错 toast：
  - `handleTaskChange` →「保存失败，已回滚本地修改」
  - `handleSplitTimeSpan` →「切割失败…」
  - `handleAddTimeSpan` →「新增时间段失败…」
  - `handleUpdateTimeSpan` →「修改时间段失败…」
  - `handleRemoveTimeSpan` →「删除时间段失败…」

### 暗病 #2：整库快照回滚 → 字段级反向补丁（前端）

`FlowProvider.tsx` `applyLocalPatch`：

- 签名从返回 `{ workUnitViewsBefore }`（整库快照）改为返回 `{ rollback: () => void }`
- 打补丁前按 payload 捕获**本次要覆盖字段的旧值**：
  - 单元字段 → 同名键旧值
  - 改时刻 → 旧 `startAt/endAt`
  - 新建段（本地 append）→ 回滚 = 按 id 移除
  - 软删（本地移除）→ 捕获整条 entry，回滚 = 原样插回
  - 行号 → 旧 `rowIndex`（包装对象区分「未捕获」与「旧值为 null」）
- `rollback` 在**当前** state 上原位还原，期间落地的其它乐观补丁（别的 unit / 别的 span / 别的字段）原样保留
- 极端时序兜底（同字段连击 + 前一笔失败，字段级回滚救不了）：失败后追加 `reconcileWorkUnits()` 拉服务端真值收敛（复用 `useWorkUnitsSync` 既有对账入口，其设计场景本就含「mutation 失败时」）

### 暗病 #3：物理删 link → 三路差量软删（后端）

`work_units.py` `update_work_unit` Step 2：

```python
# 原：全删该 unit 的 link（session.delete）→ 按 incoming 重建，布局靠快照回迁
# 现：按 span_id 三路差量，link 一律不物理删除
#   ① 命中：link.is_active=True 复活，布局原地保留（无需快照回迁）
#   ② 新增：span 幂等 upsert + _bind_time_span 建 link
#   ③ 缺席：link.is_active=False + span.is_active=False（口径对齐 set_span_active）
```

- link id 稳定 → 撤销栈持有的引用不再失效
- 合 PSQL 零删除铁律
- 与 `9da362a` 读端过滤配合：软删段不回灌；自愈条件是「从未有过 link」，全段软删不会被复活
- 行为等价：编辑弹窗删段 = incoming 缺席 = 软删，用户观感不变
- 无 schema 变更，不需要 migration

## 三、验证状态

- [x] 后端 `py_compile` 通过
- [x] 前端 `tsc --noEmit`：FlowProvider 零新增报错（其余报错均为暗病 #10 登记的历史遗留）
- [ ] 端到端回归（见下）

## 四、回归清单

- [ ] 拖拽/resize/编辑正常落库，无新报错 toast
- [ ] 断网（DevTools Offline）后拖一条 bar：弹「保存失败，已回滚本地修改」且 bar 弹回原位，其它任务的未落库操作不受影响
- [ ] 断网执行裁剪节假日：弹「裁剪部分失败（已完成 N 步）」（done[] 兜底首次真实生效）
- [ ] 编辑弹窗删除一段后保存：刷新后该段消失（差量软删），其余段行号不变
- [ ] 删除全部段再保存：任务不被 Step 5.5 自愈复活
- [ ] Ctrl+Z 撤销失败时弹「撤销落库失败」且可重试
- [ ] 《软删段幽灵复活与撤销误触问题》第六节 5 条验证清单（`9da362a`，仍未跑）

## 五、遗留与边界

- **复合操作部分失败的撤销语义**（切割第二步失败后 Ctrl+Z，inverse 对未创建段 setActive 会 404）：既有设计边界，本次未动，仅裁剪有 done[] 精确回滚
- **失败对账的并发窗口**：`reconcileWorkUnits()` 全量回写时，其它任务在途写入若未落库会被暂时覆盖，下次刷新收敛；仅失败路径触发，可接受
- 暗病 #4~#10（中/低优先）维持登记状态，见原事故文档第五节
