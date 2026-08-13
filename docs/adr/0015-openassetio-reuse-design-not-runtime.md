# ADR-0015: DCC 资产桥复用 OpenAssetIO「设计标准」而非「运行时库」

- 日期: 2026-06-22
- 状态: Accepted
- 决策人: 阿皓
- 影响范围: `server/forge_server/apps/dcc`（DCC 资产桥，当前为空桩）、本地监听层、未来 DCC 端集成

## Context

FORGE 的 DCC 形态是 **Web 嵌入 + 本地监听桥**：用 Web UI 替代传统原生 GUI，本地监听层在 Web UI 与 DCC 进程之间做资产解析 / 落地 / 发布。`apps/dcc` 目前是空 Python 桩（py3.13），属于待设计的绿地。

OpenAssetIO 是 ASWF 旗下的开源**互操作标准 + 运行时库**（`openassetio` v1.0.2，stable，Apache-2.0），定位「DCC 宿主 ↔ 资产管理系统」之间的抽象接口，领域与 FORGE 的 asset / dcc / pipeline 高度重合。

它实际由三层组成：

| 层 | 内容 | 谁提供 |
|---|---|---|
| **API 运行时**（`openassetio` 库） | 桥接管道：`Manager`/`Host` 包装类、插件加载器、`TraitsData`、`BatchElementError`、`EntityReference` 校验 | 库直接给（C++ 核心 + Python 绑定） |
| **Trait 词汇标准**（`openassetio-mediacreation`） | 资产语义词汇：`LocatableContent` 等 trait / specification | 库给词汇定义 |
| **Manager 实现**（连 FORGE 后端那段 `resolve`/`register` 业务逻辑） | — | **必须自己写** |

**关键洞察**：「复用」可以指两件成本完全不同的事——

- **复用设计 (A)**：照 OpenAssetIO 的 trait 词汇、`resolve/register/preflight` 语义、`forge://` 风格 entity reference 来**设计自己的契约**。近乎零依赖，白嫖 VFX 行业沉淀的接口形状。
- **复用运行时 (B)**：真的 `import openassetio`，把它的派发 / 插件 / 数据容器当桥的底层执行内核。这是引入**编译型 native 依赖 + 整套执行范式**。

库不省真正的活——`resolve()` 里查 FORGE server、落地贴图永远是自有业务逻辑；它省的是「接口形状设计 + 序列化格式」，并在有第三方工具时带来互操作。

## Decision

**复用 OpenAssetIO 的设计标准 (A)，暂不引入运行时库 (B)。**

1. **现在做**：`apps/dcc` 桥的契约**照 OpenAssetIO 形状设计**——
   - 动词对齐 `resolve` / `register`（解析 / 发布）
   - 资产引用用稳定 `forge://asset/{id}`，**禁止在 DCC 工程里存裸文件路径**
   - 元数据按 trait 分组的思路组织（参考 MediaCreation 词汇）
   - 用**纯 Python 自定义薄实现**跑通派发，不依赖 `openassetio` 包

2. **先不做**：不把 `openassetio` 加入依赖。

3. **升级触发条件**（满足任一才引入运行时库 B）：
   - 客户现成的 Maya/Houdini/Nuke 管线要直接解析 / 发布 FORGE 资产 → 把桥包成 OpenAssetIO **manager plugin**
   - FORGE 的 DCC 端要消费第三方资产管理系统 → 实现 **host** 侧

因契约本就是它的形状，升级时包一层 `ManagerInterface` 即可，**零重写**。

### 取舍判据（底层执行要不要拿它）

> 桥要对接的 DCC 后端是否 **>1 个** / 是否要 **批量解析** / 元数据是否要 **结构化 trait 分组**？三者中 ≥2 个 yes → 届时直接复用它的执行内核，别自造派发 / 插件 / 数据容器；否则薄自实现更省。

当前 `apps/dcc` 为空、后端单一、无第三方消费方，判据不满足。

## Consequences

### 正面
- ✅ 白嫖成熟接口设计，不重造 VFX 已验证的 `resolve/register` 语义与 entity reference 模型
- ✅ 零 native 依赖、零打包负担，绿地阶段实现最轻
- ✅ 契约即 OpenAssetIO 形状，未来互操作可零重写升级
- ✅ `forge://` 稳定引用从第一天就规避「资产移动 / 重导致工程断链」

### 负面
- ⚠️ 自定义薄实现需自行维护派发 / 错误模型，规模长大后可能重复 OpenAssetIO 已有能力
- ⚠️ 「照形状设计」依赖人工对齐 spec，无编译期约束保证与标准一致

### 中性
- 🔄 OpenAssetIO 运行时库决策延后到互操作触发，不在本 ADR 拍死
- 🔄 `openassetio` 是 C++ 编译扩展，真要进各 DCC 进程需按其内置 Python 版本 / ABI 配 wheel（Maya/Houdini 各异）——此打包成本归属未来 (B) 决策

## Alternatives Considered

### Alt 1: 直接引入 `openassetio` 当桥的底层执行内核
**拒绝（现阶段）**：无第三方互操作消费方时核心价值用不上，却要背 native 依赖 + 范式锁定 + 各 DCC wheel 打包成本；取舍判据不满足。

### Alt 2: 完全自定义、不参考 OpenAssetIO
**拒绝**：等于重造 VFX 行业已沉淀的接口设计；且将来若需互操作，自有形状与标准不兼容，升级成本高。

### Alt 3: 在 Web 后端 / 浏览器侧集成 OpenAssetIO
**拒绝**：语言与运行位置不匹配——它是 Python/C++、DCC 同进程运行，浏览器与 Web 服务都不是其目标载体。

## Implementation Plan

待 `apps/dcc` 桥进入实现阶段时，先草定最小接口（`resolve` / `register` + `forge://` 引用规范），再据取舍判据决定是否升级到运行时库。
