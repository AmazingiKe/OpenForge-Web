// 用户偏好 Key 注册表（唯一住所）
// 与 docs/backend/organization/user-preference-keys.md 保持镜像
// 新增 key 必须同步更新 MD 文档

export const PREF_KEYS = {
  TIMELINE_HIDDEN_DEPARTMENTS: "timeline.hiddenDepartments",
  TIMELINE_VIEW_SETTINGS: "timeline.viewSettings",
} as const

export type PrefKey = (typeof PREF_KEYS)[keyof typeof PREF_KEYS]
