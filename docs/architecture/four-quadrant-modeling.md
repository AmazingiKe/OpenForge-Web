# 四象建模法 · Four-Quadrant Modeling

> 本项目数据建模的根本哲学。
> 任何 schema 设计争议，先回到本文校准。

---

## 一句话定义

**项目 → 业务 → 任务 → 时间**，四象独立、关系承载语义、时间零语义。

---

## 1. 核心结论（先看这里）

| 象 | 实体 | 角色 | 是否带业务语义 |
| --- | --- | --- | --- |
| 物质 | Project | 物理边界（预算 / 交付承载体） | ✅ 有 |
| 类型 | WorkKindCategory | 本体类型（这是什么性质的事） | ✅ 有 |
| 实例 | WorkUnit | 具体存在（类型的实例化） | ✅ 有 |
| 时空 | TimeSpan | 纯物理时间量 | ❌ **无** |

四象之间**只通过 ID 引用**，**绝不通过字段嵌入**。

```
              Project（物质 / 边界）
                 │ 1 : N (project_id)
                 ▼
            WorkKindCategory（类型 / 性格）
                 │ 1 : N (work_kind_id)
                 ▼
              WorkUnit（实例 / 任务）
                 │ N : N (via WorkTimeLink)
                 ▼
              TimeSpan（时空 / 纯物理）
```

---

## 2. 三条铁律

### 铁律一 · 时间零语义

> 时间就是时间, 不是计划, 不是实际, 不是基线, 不是任何业务概念.

- TimeSpan 表只能有 `start_at` / `end_at` / 物理元数据(`is_active` 等), **永远不准**出现 `span_kind` / `purpose` / `phase` 等业务字段
- 同一段物理时间 `2026-05-27 10:00→11:00`, 在数据库里**只存一次**
- 一段时间本身既不计划也不实际, **是任务对它的态度决定了它的身份**

#### 反例(禁止)

```python
# ❌ 错误: 时间被业务概念污染
class TimeSpan:
    start_at: datetime
    end_at: datetime
    span_kind: str  # PLANNED / ACTUAL / BASELINE  ← 禁止
```

#### 正例(正确)

```python
# ✅ 正确: 时间纯净, 语义在关系上
class TimeSpan:
    start_at: datetime
    end_at: datetime
    is_active: bool

class WorkTimeLink:
    work_unit_id: str
    time_span_id: str
    link_kind: str  # PLANNED / ACTUAL / BASELINE  ← 在这里
```

### 铁律二 · 关系承载语义

> "X 把 Y 当作什么" 是关系的属性, 不是 X 或 Y 的属性.

借鉴 RDF 三元组思路:

```
(主语) Task  -- (谓语) was_planned_for  --> (宾语) TimeSpan
(主语) Task  -- (谓语) actually_used    --> (宾语) TimeSpan
```

**语义在谓语(关系)上**, 主宾不背语义.

适用范围:
- 计划 / 实际 / 基线 → 在 `WorkTimeLink.link_kind`
- 任务负责人 / 协作人 / 观察者 → 在 user-task 关联表的 `role` 字段
- 业务的归属项目 / 关联项目 → 在 project-kind 关联表上

### 铁律三 · 纯度梯度

> 越底层的实体, 语义越少, 复用性越高.

| 层级 | 语义浓度 | 复用能力 |
| --- | --- | --- |
| Project | 高 | 低(项目唯一) |
| WorkKind | 高 | 中(可被多任务引用) |
| WorkUnit | 中 | 中(可被多时间引用) |
| TimeSpan | **零** | **高(任何任务都能引用)** |

**TimeSpan 是唯一的无语义实体, 它能被任何业务、任何任务、任何项目共享而不污染.**

这是这套抽象优雅的根源.

---

## 3. 为什么这样设计 · 哲学依据

### 物理学类比

牛顿时空观:
- 时间是**绝对的、独立的、不被事件改变**的背景
- 事件发生在时间里, 时间不被事件染色

四象建模法的时空观:
- TimeSpan 是**绝对的、独立的、不被业务染色**的实体
- 任务挂载到时间, 时间不被任务染色

### 业务后果

| 收益 | 代价 |
| --- | --- |
| 同一段时间可被多个任务共享(开会同时记多人考勤) | 跨多态查询需要 JOIN |
| 一个任务可有多个非连续时间段(拍摄中断 / 补镜 / 返工) | service 层负责约束完整性 |
| 加业务类型 = 加 WorkKind 配置, 不动 schema | 数据库无法强制 `requires_assignee` 等行为约束 |
| 计划 vs 实际偏差分析天然支持(同一 TimeSpan 多重角色) | 前端表单需要做 link_kind 区分 |
| Schema 5 年不重构 | 学习曲线略陡 |

---

## 4. 应用边界 · 万物皆可

只要满足"**有性质、有实例、有时间**"三要素的业务, 都能塞进这套抽象, **无需 schema 变更**.

| 现实场景 | WorkKind | WorkUnit | TimeSpan |
| --- | --- | --- | --- |
| VFX 镜头制作 | SHOT_VFX | shot-001 | 排期段 |
| 外包合同 | OUTSOURCE | vendor-X 合同 | 合同周期 |
| 内部会议 | MEETING | 周会-2026W22 | 周二 10:00-11:00 |
| 假勤 | LEAVE | 张三-病假 | 5/27 全天 |
| 设备租赁 | EQUIPMENT_RENT | ARRI 摄影机 #3 | 拍摄期 |
| 资产采购 | PURCHASE | 硬盘采购单 #221 | 入库日 |
| 灯光本职 | LIGHTING | 棚 A 主灯方案 | 装机日 |
| 报销 | EXPENSE | 差旅报销 #99 | 发生日 |
| 软件 license | LICENSE | Houdini Indie ×5 | 订阅期 |
| 培训 | TRAINING | 新人 Nuke 培训 | 8/1-8/3 |

---

## 5. 已知风险与守门人

### 风险一 · 数据库无法守约束

WorkKindCategory 上的 `requires_time_span` / `requires_assignee` 等行为开关, **PostgreSQL 自身无法强制**.

- 现状: 约束流失到 service 层 `if kind.requires_xxx: raise`
- 应对: **service 层是唯一守门人**, 禁止前端 / 脚本绕过 service 直接写表
- 长期方案: 引入 `WorkKindFieldRequirement` 元数据表统一校验(待评估)

### 风险二 · 多态明细表查询复杂

`detail_table_code` 路由四张明细表(PRODUCTION / OUTSOURCE / INTERNAL / EXTRA), 跨表统一查询需要 LEFT JOIN 多张表.

- 应对: 通过 `DetailServiceFactory` 多态分发, 单次查询不跨表

### 风险三 · TimeSpan 孤儿数据

TimeSpan 可独立存在, 删除 WorkTimeLink 时若不级联清理, 会产生无主时间片.

- 应对: 定期清理任务 / 软删除策略(`is_active`)

---

## 6. 扩展规则 · 当你想加字段时

按以下决策树判断字段归属:

```
这个字段描述的是 ──┬── 物理时间事实(start/end/时区) ────► TimeSpan
                  ├── 任务的固有属性(名称/状态/归属人) ──► WorkUnit
                  ├── 业务类型的规则(是否必填/默认值) ───► WorkKindCategory
                  ├── 项目的边界信息(预算/交付/团队) ───► Project
                  └── 两个实体间的关系性质(角色/权重) ──► 关联表
```

**如果你正在往 TimeSpan 加业务字段, 停下来.** 它一定该去关联表.

---

## 7. 历史与签名

- **创立时间**: 2026-05-27
- **作者**: 阿皓 · 灯光师 & TD Pipeline
- **思想源流**:
  - ECS(Entity-Component-System) · 游戏 / DCC 引擎扩展思路
  - RDF 三元组 · 语义网关系建模
  - 牛顿绝对时空观 · 时间作为不变背景
  - iCal / Google Calendar · 时间作为一等实体

> 大多数排期系统活不过 3 年就要重构, 根因都是当年把业务字段嵌进了时间 / 任务 / 用户实体.
> 四象建模法的存在意义是: **绕开所有这些坑, 让 schema 5 年后依然年轻**.
