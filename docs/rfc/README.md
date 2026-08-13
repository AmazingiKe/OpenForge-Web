# RFC 提案文档

## 职责

存放**待讨论 / 征求意见**的方案提案 (Request For Comments). 定稿后再转为 `plans/` 执行计划, 或沉淀为 `adr/` 决策记录.

## 何时写 RFC (vs Plans vs ADR)

| 类型    | 目的                       | 状态       |
| ------- | -------------------------- | ---------- |
| `rfc/`  | 提出方案, **未定** 要不要做 | 讨论中     |
| `plans/`| **已定要做**, 拆执行步骤    | 待执行     |
| `adr/`  | **已做完**, 记录为何这样选  | 历史决策   |

典型流程: `rfc → plans → 代码 → adr`

## 命名规范

```
YYYY-MM-<topic>.md
```

示例: `2026-05-permission-db-driven.md`

## 文档头建议

```markdown
---
status: draft | discussing | accepted | rejected | superseded
owner: 阿皓
created: 2026-05-27
---
```

## 文档结构建议

- **背景** — 当前痛点 / 触发原因
- **目标** — 想解决什么, 不解决什么
- **方案** — 至少给 2 个候选 (A / B / C), 列权衡
- **推荐** — 选哪个, 为什么
- **风险** — 已知坑 / 不确定点
- **后续** — accepted 后拆到 plans/ 的步骤
