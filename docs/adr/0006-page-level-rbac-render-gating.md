# ADR-0006: 页面级 RBAC 采用"路由公开 + 渲染门控"模型

- 日期: 2026-05-25
- 状态: Accepted
- 决策人: 阿皓
- 影响范围: 全前端路由 / TopBar / 各 feature 页面入口 / 全后端 GET 接口守卫

## Context

权限系统 v2（ADR 外另见 `docs/backend/auth/specs/认证授权重设计_v2.md`）已完成 P1：四张 auth 表、五个预置角色、`require_permission` 路由守卫、`usePermission` hook、项目列表写按钮显隐。但页面级访问控制还没落地，体感问题：

1. **TopBar 7 个入口对所有角色一视同仁**：ARTIST 能点进"资金中心"看到完整数据，仅靠后端守卫挡写接口，读接口几乎没挂权限。
2. **三个本质不同的概念被频繁揉在一起**：
   - 能不能访问页面（权限问题，安全边界）
   - 该不该在导航里露出入口（体验问题）
   - 用户自己想不想看（个人偏好）
3. **现有权限码 READ/WRITE 不齐**：seed 里 `FLOW.VENDOR` / `SETTINGS.ROLE` / `SETTINGS.PERMISSION` / `SETTINGS.AI_PROVIDER` / `SETTINGS.SYSTEM_CONFIG` 都只有 WRITE 没 READ，无法表达"能看不能改"。

页面本身已经做到单页单功能、互相充分解耦，不存在"半边能看半边不能看"的场景，所以权限粒度天然可以对齐到页面级 —— 比字段级 / 组件级简单且足够。

## Decision

采用**"路由公开 + 渲染门控 + 单一真相源权限码"**的页面级 RBAC：

1. **路由不挡，渲染挡**：所有路由对登录用户公开，URL 直访不会 404 / 重定向；进入页面后由 `<PermissionGate>` 检查权限，无权限渲染统一的 `<NoPermissionPage>`。
2. **每页一组双码**：`<MODULE>.<RESOURCE>.READ`（进入并查看）+ `<MODULE>.<RESOURCE>.WRITE` 或 `WRITE_ANY`（页内编辑）。READ 同时驱动三处消费方，WRITE 控制页内控件可用性。
3. **权限码是唯一真相源**：TopBar nav 可见性、`<PermissionGate>` 路由级判定、页面内控件显隐，全部读同一张 `NAV_PERMISSION_MAP`（`shared/constants/nav.ts`），从根上杜绝"按钮可见但点进去 403"的体验撕裂。
4. **三层职责分离**：

| 层 | 消费 | 无权限行为 | 性质 |
|---|---|---|---|
| TopBar nav | READ | 入口正常露出（不藏） | 体验 |
| 页面渲染门控 | READ | 渲染 `<NoPermissionPage>` | 体验 + 引导 |
| 页面内控件 | WRITE / WRITE_ANY | 隐藏或只读 | 体验 |
| 后端接口 | 同上权限码 | 403 | **安全底线** |

5. **nav 入口不藏**：用户点进去会看到无权限页（含"需要 xxx 权限，请联系管理员"+ 返回按钮），不做按钮灰显或入口隐藏。

## Consequences

### 正面

- **单一真相源**：权限码改一处，nav / 路由门控 / 页内控件三处同步生效，永远不会漂移。
- **URL 可分享 / 可收藏**：因为路由公开，分享给同事的链接对方点开至少能看到"需要权限"提示，而不是莫名 404。
- **撞墙体验有引导**：无权限页可以明确告诉用户缺什么权限码、找谁开通，比 nav 默默藏掉更友好。
- **后端安全独立成立**：前端三层全是体验层，安全完全由后端 `require_permission` 兜底，前端被绕过也无害。
- **粒度可控**：页面级颗粒度，权限码总量 = 页面数 × 2，可数可维护，避免字段级权限的爆炸。
- **未来可演进**：若后续个别页面需要"半屏可见半屏可改"，可在该页内追加 `<PermissionGate>` 子节点，不破坏现有契约。

### 负面

- **权限码新增 5 个 READ**：`FLOW.VENDOR.READ` / `SETTINGS.ROLE.READ` / `SETTINGS.PERMISSION.READ` / `SETTINGS.AI_PROVIDER.READ` / `SETTINGS.SYSTEM_CONFIG.READ`，对应 5 个预置角色的映射要重排。
- **路由公开 = 多一次往返**：用户点进去才知道没权限，比"nav 藏入口"多一步操作。但鉴于角色稳态后用户不会反复点没权限的入口，可接受。
- **后端 GET 接口要补守卫**：当前只挂了 WRITE 类 `require_permission`，所有 READ 类接口都要补一遍。工作量集中但纯粹机械。

### 中性

- 需要新建 3 个共享组件 / 常量：`shared/constants/nav.ts`、`shared/components/NoPermissionPage.tsx`、`shared/components/PermissionGate.tsx`。
- 各 feature 页面入口要 wrap 一层 `<PermissionGate>`，约 8~12 个文件改动点。
- `SettingsPage.tsx` 内部按 tab 拆门控起步先做页面级，tab 级按需再拆（避免一次铺太细）。
- "个人偏好隐藏不感兴趣的入口"是第三层，本 ADR 不涉及，留待后续按需引入用户偏好表。

## Alternatives considered

### 方案 A：路由守卫直接 redirect 到 /403

- 拒因：URL 直访会变成跳转，分享链接体验差；和"页面公开"原则冲突；redirect 让 history 多一条无意义记录。

### 方案 B：TopBar nav 按权限隐藏入口

- 拒因：用户看不到"为什么这个功能我没有"，沟通成本高；URL 直访仍能进入（除非再加路由守卫），等于把同一规则写两遍；管理员调权限时无法预览效果。

### 方案 C：为 nav 单独设计 `NAV.XXX.SHOW` 权限码

- 拒因：权限点翻倍且与真实页面权限永远存在漂移风险；管理员需要理解两套权限的关系，违反单一真相源；属于过度设计。

### 方案 D：后端动态下发 nav 配置（按角色返回菜单树）

- 拒因：实现成本高、缓存复杂、调试困难；前端纯静态映射表足够覆盖当前业务规模，杀鸡用牛刀。

### 方案 E：字段级 / 组件级细粒度权限

- 拒因：当前页面单页单功能、互相解耦，没有"半边能看半边不能看"的真实场景；提前引入会让权限码爆炸、配置复杂度不可控；YAGNI。
