# Plans 计划文档

## 职责

存放**待执行 / 进行中**的方案与计划. 执行完归档到 `done/`, 留下决策上下文.

## 何时写

- 改动跨多个模块 / 多次 commit
- 涉及 DB schema / 权限模型 / 重要架构调整
- 想先和 Claude 对齐方案再下手

## 命名规范

```
YYYY-MM-<topic>.md
```

示例: `2026-05-permission-refactor.md`

## 文档头建议

```markdown
---
status: draft | approved | in-progress | done
owner: 阿皓
created: 2026-05-27
---
```

## 流程

1. 新计划 → `docs/plans/<file>.md`, status: draft
2. 沟通定稿 → status: approved
3. 开干 → status: in-progress
4. 完成 → 移到 `docs/plans/done/`, status: done (不删, 留档)

## 与 ADR 的边界

- `plans/` = "要做什么 + 怎么做"(执行计划)
- `adr/` = "为什么这样选"(架构决策记录, 长期参考)

执行完的 plans 若沉淀出长期决策, 抽出来另写一份 ADR.
