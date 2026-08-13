# DCP Forge 文档中心

> 公开版说明：本目录保留项目的架构、设计、故障复盘和历史方案文档。真实内网地址、账号、域名及部署身份已经脱敏；部分历史文档可能与当前代码存在差异，发生冲突时以当前代码、根目录 README 和已接受的 ADR 为准。

按 **职责分层** 组织：`frontend/`（前端 UI 与组件）、`backend/`（后端服务、模块、数据库）、`deploy/`（部署运维）、`release/`（版本与发布说明）、`reports/`（各业务分析/待办报告）、`_meta/`（项目规范）。

---

## 📐 项目规范

| 文档 | 说明 |
|------|------|
| [文档编写规范](./_meta/文档编写规范.md) | 如何编写和组织文档 |
| [代码规范](./_meta/代码规范.md) | Python / TypeScript 编码标准 |
| [架构规范](./_meta/架构规范.md) | 系统架构设计原则 |
| [API 设计规范](./_meta/API设计规范.md) | RESTful API 设计指南 |
| [Git 工作流规范](./_meta/Git工作流规范.md) | 分支策略与提交规范 |
| [Changelog 与产品发布说明规范](./_meta/Changelog与产品发布说明规范.md) | 技术更新记录与产品发布说明的区分与写法 |

---

## 🖥️ 前端文档（`frontend/`）

前端 UI、组件、交互。

**规范方案**
- [页面 UI 硬编码解决方案](./frontend/specs/页面ui硬编码解决方案.md)

**问题修复**
- [reset 样式导致全页面布局紧凑问题](./frontend/bugfix/reset样式导致全页面布局紧凑问题.md) — 自定义 reset 与 Tailwind Preflight 冲突

> 分析/待办报告统一收录在顶层 [`reports/`](#-分析报告reports)。

### 日期选择控件（`frontend/date-controls/`）
见 [date-controls/README](./frontend/date-controls/README.md)。

### 时间线组件（`frontend/timeline/`）
Flow 任务排期的核心交互组件。

- 概览：[时间线双向 Resize 问题记录](./frontend/timeline/时间线双向Resize问题记录.md)
- 规范：[时间线撤回功能方案](./frontend/timeline/specs/时间线撤回功能方案.md) · [时间线组件拆分方案](./frontend/timeline/specs/时间线组件拆分方案.md)
- 当前 bugfix：拖拽吸附偏移 / 数据不更新 / 边界事件丢失 / 偏移回弹（见 [`./frontend/timeline/bugfix/`](./frontend/timeline/bugfix/)）
- 历史归档：拖拽延迟系列排查记录（见 [`./frontend/timeline/bugfix/archive/`](./frontend/timeline/bugfix/archive/README.md)）

---

## ⚙️ 后端文档（`backend/`）

后端服务、业务模块、数据库。

### 核心层（`backend/core/`）
后端全局架构与基础设施，对应 `forge_server/core/`。

- [后端架构重构计划](./backend/core/specs/后端架构重构计划.md)
- 使用指南：[代码结构说明](./backend/core/guides/代码结构说明.md) · [日志系统使用指南](./backend/core/guides/日志系统使用指南.md)
- 问题修复：[数据库连接池空闲断连问题](./backend/core/bugfix/数据库连接池空闲断连问题.md) · [测试问题修复记录](./backend/core/bugfix/测试问题修复记录.md)

### AI 模块（`backend/ai/`）
- [AI 接口规范](./backend/ai/specs/AI接口规范.md)
- [AI 模块说明](./backend/ai/specs/AI模块说明.md)
- [公司知识库 RAG 方案](./backend/ai/specs/公司知识库RAG方案.md)
- [状态面板 AI 建议方案](./backend/ai/specs/状态面板AI建议方案.md)

### 认证模块（`backend/auth/`）
- [内网登录认证说明](./backend/auth/specs/内网登录认证说明.md)

### Flow 模块（`backend/flow/`）
任务流程、排期、工作单元、成本计算。

**规范方案**
- [任务系统 V2 规范](./backend/flow/specs/任务系统V2规范.md)
- [多步任务建模方案](./backend/flow/specs/多步任务建模方案.md)
- [时间重叠平分方案](./backend/flow/specs/时间重叠平分方案.md)
- [资金面板改造方案](./backend/flow/specs/资金面板改造方案.md)
- [计算层有效工时方案](./backend/flow/specs/计算层有效工时方案.md)
- 成本计算：[阶段一·剔除开关字段](./backend/flow/specs/成本计算_阶段一_剔除开关字段.md) · [阶段二·节假日配置与计算](./backend/flow/specs/成本计算_阶段二_节假日配置与计算.md) · [节假日剔除方案](./backend/flow/specs/成本计算节假日剔除方案.md)

**问题修复**
- [MultiSelectDialog 树形数据乱序与显示截断](./backend/flow/bugfix/MultiSelectDialog-树形数据乱序与显示截断.md)
- [外包任务创建失败 — 外键约束错误](./backend/flow/bugfix/外包任务创建失败-外键约束错误.md)
- [资金面板外包与直出构成显示问题](./backend/flow/bugfix/资金面板外包与直出构成显示问题.md)
- [时间重叠平分方案 — 历史版本](./backend/flow/bugfix/时间重叠平分方案-历史版本.md) — 已废弃，仅供归档

### 数据库（`backend/database/`）
- 数据库结构：[当前数据库结构](./backend/database/schema/当前数据库结构.md) · [KTRK-Kidoo 数据库结构](./backend/database/schema/KTRK-Kidoo数据库结构.md) · [外部数据库结构](./backend/database/schema/外部数据库结构.md)
- 数据迁移：[数据迁移记录](./backend/database/migration/数据迁移记录.md) · [源到目标数据迁移方案](./backend/database/migration/源到目标数据迁移方案.md)

### 企业微信（`backend/wecom-wechat/`）
- [Wecom 运作原理](./backend/wecom-wechat/wecom运作原理.md)
- [Wecom 用户数据同步方案](./backend/wecom-wechat/wecom用户数据同步方案.md)
- [Wecom 表关系和同步方案](./backend/wecom-wechat/wecom表关系和同步方案.md)
- 规范：[Wecom 启动流程优化方案](./backend/wecom-wechat/specs/wecom启动流程优化方案.md) · [微信令牌管理机制](./backend/wecom-wechat/specs/微信令牌管理机制.md)

---

## 🚀 部署运维（`deploy/`）

- [Web 部署运维指南](./deploy/Web%20部署运维指南.md)
- 规范：[Web 蓝绿部署方案](./deploy/specs/Web%20蓝绿部署方案.md) · [备份服务实现方案](./deploy/specs/备份服务实现方案.md) · [容灾与备份方案](./deploy/specs/容灾与备份方案.md)

---

## 📦 版本与发布（`release/`）

- **技术 Changelog**（面向开发）见 [`./release/changelog/`](./release/changelog/)
- **产品发布说明**（面向全员）见 [`./release/release-notes/`](./release/release-notes/)

---

## 📊 分析报告（`reports/`）

独立收录各业务的分析报告与待办报告，按业务分子目录。

### 前端（`reports/frontend/`）
- [UI 一致性问题报告](./reports/frontend/UI一致性问题报告.md)
- [UI 美术风格分析报告](./reports/frontend/UI美术风格分析报告.md)
- [项目选择框架已知问题与决策](./reports/frontend/项目选择框架已知问题与决策.md)

---

## 📁 目录结构

```
docs/
├── _meta/                      # 项目规范
├── frontend/                   # 前端
│   ├── specs/  bugfix/
│   ├── date-controls/          # 日期控件
│   └── timeline/               # 时间线组件
│       ├── specs/  bugfix/{archive/}
├── backend/                    # 后端
│   ├── core/                   # 全局架构与基础设施
│   │   ├── specs/  guides/  bugfix/
│   ├── ai/specs/
│   ├── auth/specs/
│   ├── flow/                   # 业务：任务/排期/成本
│   │   ├── specs/  bugfix/
│   ├── database/
│   │   ├── schema/  migration/
│   └── wecom-wechat/           # 企业微信
│       └── specs/
├── deploy/                     # 部署运维
│   └── specs/
├── release/                    # 版本与发布
│   ├── changelog/              # 技术 Changelog
│   └── release-notes/          # 产品发布说明
├── reports/                    # 各业务分析/待办报告
│   └── frontend/              # 前端报告
└── README.md
```

---

*最后更新: 2026-05-06*
