---
status: draft
owner: 阿皓
created: 2026-05-27
---

# RFC: 前端权限体系待补齐项

## 背景

页面级 RBAC 已落地 (见 [ADR-0006](../adr/0006-page-level-rbac-render-gating.md)), 路由层 `<PermissionGate>` + `NoPermissionPage` 渲染门控工作正常. 但目前仍有体验硬伤与模型语义错位, 本 RFC 盘点 6 项待办, 排优先级, 征求是否分批执行.

## 目标

- ✅ 解决 "看得到入口、点进去 403" 的体验割裂
- ✅ 修复 Salvage 复用 SETTINGS.VIEW 的语义错位
- ✅ Settings 子页颗粒度细化 (角色权限管理页与普通字典页区分)
- ⬜ 不解决: 后端 Salvage/Account/Search/WeChat/Kidoo 端点鉴权 (内网信任, 另立 RFC)

## 待办清单

### P0-1 · Nav 菜单按权限隐藏入口 🔴

- **现状**: 无权用户能看到 AdFlow / Settings 入口, 点进去才显示 🔒 NoPermissionPage
- **改法**: 顶层 nav 渲染前消费 `PAGE_PERMISSIONS`, 无权直接不渲染入口
- **影响范围**: `MainLayout` 或顶层 nav 组件 (一处)
- **工作量**: AI 生成 15 min + 人工 review/调试 30 min
- **风险**: 低. 现有 `usePermission` hook 直接可用

### P0-2 · AdFlow 内部按钮按权限隐显

- **现状**: 仅持 `ADFLOW.VIEW` 的用户能看到"新建/删除/编辑"按钮, 点了才 403
- **改法**: 用现成的 `<RequirePermission codes={[ADFLOW.EDIT]}>` 包写操作按钮
- **影响范围**: AdFlow 项目列表 / 详情页 / 任务列表的所有写操作按钮
- **工作量**: AI 生成 30 min + 人工 review/集成 1 h (需要梳理所有按钮)
- **风险**: 中. 漏一个按钮 = 体验小瑕疵, 但后端已有 EDIT 拦截兜底

### P1-3 · Salvage 独立权限点 🟡

- **现状**: `PAGE_PERMISSIONS.SALVAGE = [SETTINGS.VIEW]` 临时复用, 语义错位 (Salvage 不是 Settings)
- **改法**:
  1. 后端 `modules/auth/constants.py` 加 `PERM_SALVAGE_VIEW` / `PERM_SALVAGE_EDIT`
  2. seed 给相应角色挂权限
  3. 前端 `shared/constants/permissions.ts` 镜像
  4. `routes/permissions.config.ts` 改一行: `SALVAGE: [PERMISSIONS.SALVAGE.VIEW]`
- **影响范围**: 后端 3 处 (constants/seed/可选 router dep) + 前端 2 处
- **工作量**: AI 生成 30 min + 人工 review 30 min + 数据库 seed 重跑 15 min
- **风险**: 中. 需要 migrate 现有用户权限映射 (老 SUPER_ADMIN/PM 自动有 "*", 普通用户需手动加)
- **依赖**: 后端先加, 前端跟

### P1-4 · Settings 子页颗粒度细分

- **现状**: `/settings/role-permissions` (角色权限管理) 与 `/settings/work-kinds` (工种字典) 同用 `SETTINGS.VIEW`, 风险等级不对等
- **改法**:
  - 角色权限管理页单独要 `ROLES.EDIT` (该权限点已存在)
  - 其他字典页保持 `SETTINGS.VIEW`
- **实现思路**: `PAGE_PERMISSIONS` 表扩展为支持 "路径前缀 → 权限" 映射, 或对 settings 子路由分别 wrap
- **工作量**: AI 生成 30 min + 人工 review 30 min
- **风险**: 低

### P2-5 · DB 驱动的页面权限注册表 🅳 (长期方案)

- **现状**: `permissions.config.ts` 硬编码在前端
- **改法**: 后端 `page_permissions` 表 → 启动时下发 → 前端 `usePagePermissions` hook 拉取注入
- **收益**: 运营在管理后台 GUI 改"页面↔权限"映射, 不发版
- **工作量**: AI 生成 4 h + 人工 review/调试/集成 1 day (乐观) ~ 3 day (悲观, 含 GUI)
- **风险**: 高. 引入运行时加载时机问题 (首屏闪烁), 需要本地缓存兜底
- **建议**: 等业务确实出现"频繁调权限映射"需求再做, 不要为未来需求买单

### P3-6 · 无权页面加"申请权限"按钮

- **现状**: `NoPermissionPage` 只有"返回"按钮
- **改法**: 加企业微信 / 邮件深链按钮, 一键找管理员
- **工作量**: AI 生成 15 min + 人工 30 min (需要确定接收人)
- **风险**: 低. 纯前端 UI

## 推荐执行顺序

| 批次 | 项 | 理由 |
| ---- | --- | ----- |
| **批次一** (本周) | P0-1, P0-2 | 体验硬伤, 收益大风险低 |
| **批次二** (下周) | P1-3, P1-4 | 模型语义修正, 后端配合 |
| **批次三** (按需) | P3-6 | 锦上添花 |
| **暂缓** | P2-5 | 等需求触发 |

## 风险与未决项

- **Salvage 权限重 seed**: 已有生产数据时, 需要 migration 脚本给现有用户角色补 `PERM_SALVAGE_*` 映射. 不可遗漏, 否则用户会突然失去访问权
- **Nav 过滤的颗粒度**: 顶层 nav 还是二级 nav 都过滤? 建议只过滤顶层, 二级 nav 保留可见性 (进了再说)
- **`<RequirePermission>` 包按钮的视觉策略**: 隐藏 vs 禁用? 建议**隐藏** (避免无权用户产生"按钮坏了"的认知)

## 后续 (accepted 后)

转 `docs/plans/2026-05-frontend-permission-batch-1.md`, 拆批次一的具体执行步骤.
