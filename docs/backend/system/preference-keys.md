# System Preference Keys 注册表

> **规范**：新增 key 必须先在此登记，再去写代码。
> 系统级全局偏好（所有用户共享一份），与个人偏好 `user_preferences` 对仗。
> 后端常量住所：`server/forge_server/modules/system/pref_keys.py`
> 前端常量住所：`client/src/shared/constants/system.ts`
> 前端类型住所：`client/src/shared/types/index.ts`（各 key 的 value interface）

## 命名规范

格式：`<module>.<feature>`，小写驼峰，点分隔。
例：`timeline.maxLanes`

---

## 已注册 Keys

### `timeline` 模块 — 排期时间线

| Key | Value Schema | 默认值 | 说明 |
|-----|-------------|--------|------|
| `timeline.maxLanes` | `{ maxLanes: number }` | `12` | 单行泳池渲染的最大泳道数硬上限，防止脏 row_index 撑出过多空行。DB 缺省时前端 fallback `TIMELINE_MAX_LANES_DEFAULT` |

### `ai` 模块 — AI 能力

| Key | Value Schema | 默认值 | 说明 |
|-----|-------------|--------|------|
| `ai.defaultProvider` | `{ provider: string \| null }` | `{ provider: null }` | AI 全局默认 provider（名称）。Agent/对话类功能统一读取；`null` = 未设置，走 provider 配置表 `is_default` 兜底 |

---

## 新增 Key Checklist

- [ ] 在本表登记 key、value schema、默认值、说明
- [ ] 后端 `pref_keys.py` 加常量字符串
- [ ] 前端 `shared/constants/system.ts` 加常量
- [ ] 后端加对应 Pydantic value schema（在 `api/v1/system/preferences.py` 的 schemas 区）
- [ ] 前端 `shared/types/index.ts` 加对应 value interface
