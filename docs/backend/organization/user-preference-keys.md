# User Preference Keys 注册表

> **规范**：新增 key 必须先在此登记，再去写代码。  
> 后端常量住所：`server/forge_server/modules/organization/pref_keys.py`  
> 前端常量住所：`client/src/shared/constants/preferences.ts`  
> 前端类型住所：`client/src/shared/types/index.ts`（各 key 的 value interface）

## 命名规范

格式：`<module>.<feature>`，小写驼峰，点分隔。  
例：`timeline.hiddenDepartments`、`dashboard.defaultView`

---

## 已注册 Keys

### `flow` 模块 — 排期时间线

| Key | Value Schema | 默认值 | 说明 |
|-----|-------------|--------|------|
| `timeline.hiddenDepartments` | `{ hiddenDeptIds: string[] }` | `[]` | 时间线用户主动隐藏的部门 ID 集合。系统永久过滤部门（NON_SCHEDULING_DEPT_IDS）不走此字段 |
| `timeline.viewSettings` | `{ minimapVisible: boolean, minimapPosition: { right: number, bottom: number } \| null, linkStyle: 'straight' \| 'bezier' \| 'orthogonal' }` | `{ minimapVisible: true, minimapPosition: null, linkStyle: 'straight' }` | 时间线视图设置聚合：minimap 显隐/面板位置（null=默认右下角）+ 段间连接线样式 |

---

## 新增 Key Checklist

- [ ] 在本表登记 key、value schema、默认值、说明
- [ ] 后端 `pref_keys.py` 加常量字符串
- [ ] 前端 `shared/constants/preferences.ts` 加常量
- [ ] 后端加对应 Pydantic value schema（在 `api/v1/account/preferences.py` 的 schemas 区）
- [ ] 前端 `shared/types/index.ts` 加对应 value interface
