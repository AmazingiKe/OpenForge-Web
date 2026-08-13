# Forge Web · Codex 项目规范

## 适用范围

- 本文件是 Codex 在仓库根目录自动加载的项目规范，适用于整个仓库。
- 首次处理仓库任务时，先完整阅读 `CLAUDE.md`；它是 Claude 与 Codex 共用的工程规则来源。本文件补充 Codex 的加载、工具和验证约定。
- 进入含有更深层 `AGENTS.md` 或 `AGENTS.override.md` 的目录时，以距离目标文件最近的规范为准。
- 当前用户明确指定的任务范围优先。发现规范互相冲突、文档明显过时或目标存在多种高影响解释时，停止实施并简要说明冲突。

## 计划与授权

- 大结构改造、跨模块修改、数据库 Schema、权限模型或多次提交的工作，先给出详细计划；收到阿皓明确授权后再实施。
- 用户明确要求“修改、实现、编写、修复”时，只视为对该请求直接覆盖范围的授权，不自动扩大到重构、提交、推送或部署。
- 计划文档遵循 `docs/plans/README.md`。长期架构决策先查 `docs/adr/`，Accepted ADR 不直接改正文；推翻时新增 ADR 并标记 supersede。

## 沟通规则

- 全程使用简体中文，结论优先，保持简洁；只展示必要的代码核心。
- 不盲目迎合。基于代码、测试或文档给出判断，并明确说明未验证项。
- 时间估算拆为“AI 生成”和“人工 review/调试/集成”，给出乐观、现实、悲观区间及主要风险。
- 只有独立并行任务能明显提升速度或质量时才使用子代理；不要为简单检索启动子代理。

## 环境与工具

- 默认宿主环境是 Windows，使用 PowerShell 语法；不要混用 Bash、cmd 与 PowerShell。
- 搜索文件或文本优先使用 `rg --files` 和 `rg`。命令执行后检查退出码与输出，失败时停止并说明。
- 修改现有文件使用补丁方式；不要在仓库散落临时脚本、草稿或生成物。
- 不修改 `node_modules/`、`dist/`、`build/`、运行日志、缓存或其他生成文件。
- 工作区可能包含阿皓或其他代理的改动。修改前先看 `git status --short`；保留并绕开无关改动。

## 安全与 Git

- 未明确要求时，不 commit、不 push、不建 PR、不部署。
- 提交时只暂存本次任务文件，禁止默认使用 `git add .`；提交前检查 `git status` 和 `git diff --staged`。
- 禁止未经明确许可执行递归删除、`git reset --hard`、force push、`git clean -fd` 或覆盖他人改动。
- Git 分支、提交、版本和发布任务必须使用 `$git-workflow` 仓库技能。

## 目录与命名

- 业务脚本统一放在仓库根 `scripts/`，并镜像业务路径。例如认证脚本放 `scripts/server/forge_server/auth/`，不要在业务模块内新增 `scripts/`。
- 脚本、变量、字段和类型名称必须与现有业务语义一致；代码标识符使用英文，代码注释使用简体中文。
- 前后端同一概念保持同名，不用近义词凑名。例如前端使用 `account` 时，后端不要另造 `me` 表示同一概念。

## 代码结构

- 不写魔法值、上帝函数或无意义的 `try/except` 兜底。
- 不使用三元或条件表达式；赋值、返回和列表推导中的条件都展开为明确的 `if/else`。
- 优先简单、单一职责、显式依赖和可测试设计；不要为假设中的未来需求过度抽象。
- 有现成实现时先复用或扩展；只有出现第二个真实使用点时才抽到 shared，避免过早通用化。

## 唯一定义

同一字段、常量或类型只保留一份定义，其他位置通过 import 使用：

| 内容 | 唯一位置 |
| --- | --- |
| 业务字符串、数字常量 | `client/src/shared/constants/index.ts` 或对应领域文件 |
| 类型、枚举、接口 | `client/src/shared/types/index.ts` 或对应领域文件 |
| API 字段映射 | `client/src/shared/api/<resource>.ts` 的 `mapXxxFromApi` |
| 选项列表 | `client/src/shared/constants/<domain>.ts` |
| 视觉 Token | `client/src/styles/tokens.css` |
| 图表颜色 | `client/src/shared/constants/chartColors.ts` |

页面只消费这些定义，不在页面内重新声明同一业务常量、接口或颜色。

## 前端规范

- 项目直接使用中文文案，不增加 i18n 查表层。
- 一次性强业务组件可直接实现；通用控件全局只保留一个。控件提供机制，业务规则通过 props 注入。
- 禁止在组件中硬编码十六进制颜色、Tailwind 任意颜色值或重复视觉常量。新增颜色先进入语义 Token；`danger` 只用于错误、删除和危险操作。
- Tailwind v4 样式入口保持 `tailwindcss → tokens → typography → utilities`；不要重新引入 `reset.css`。全局基础覆盖放在 `@layer base`。
- 设计评审以当前 `tokens.css`、现有共享组件和最新代码为准。`docs/reports/frontend/` 的旧版 UI 报告只能用于历史参考。
- 保留各业务模块的用途与辨识度，同时统一 Forge 的字体、颜色语义、控件机制、焦点态和页面壳。

## Salvage 约束

- 修改 `client/src/features/salvage/` 或 `server/salvage_service/` 前，先读 `docs/adr/0016-salvage-three-panel-refactor.md` 和 `server/salvage_service/README.md`。
- 保持项目、整理、任务三面板；归档操作内联，不恢复独立归档 Dashboard 或 Locks 页面。
- 所有长任务以统一 `/jobs`、`salvage_jobs` 和 `state × phase` 契约为真源。任务进度使用 DB Pull；只有主机高频指标使用 SSE。
- 扫描保持手动触发和单例冲突语义；恢复任务表示新建一行从头执行，不伪装成断点续跑。
- `server/salvage_service/docs/specs/job-progress-plan.md` 与旧 OpenAPI 含已过时内容；与 ADR-0016 或当前代码冲突时，不作为实现依据。

## 验证与交付

- 修改前端 TypeScript 后，在 `client/` 运行 `npx tsc --noEmit`；必须 0 错误，禁止用 `as any`、`@ts-ignore` 或 `@ts-expect-error` 压制。
- 前端交付或提交前，在 `client/` 运行 `npm run build`。Vite build 不替代 TypeScript 检查。
- 修改 Salvage Go 代码后，在 `server/salvage_service/` 运行 `go test ./...` 和 `go build ./...`。
- 其他模块运行与改动范围相称的现有测试或检查。无法执行时明确说明原因，不把未验证描述为完成。

## 仓库技能

- `$git-workflow`：分支、提交、PR、版本号、Tag 和发布流程。
- `$release-notes`：编写 `docs/release/release-notes/` 下的产品更新说明。
- `$comp-context`：生成可复制到下一段对话的续传交接，不写入文件。
