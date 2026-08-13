// 系统偏好 Key 注册表（唯一住所）
// 与 docs/backend/system/preference-keys.md 保持镜像
// 与个人偏好 constants/preferences.ts 对仗（此为全局，所有用户共享一份）
// 新增 key 必须同步更新 MD 文档

export const SYSTEM_PREF_KEYS = {
  TIMELINE_MAX_LANES: "timeline.maxLanes",
  AI_DEFAULT_PROVIDER: "ai.defaultProvider",
} as const

export type SystemPrefKey = (typeof SYSTEM_PREF_KEYS)[keyof typeof SYSTEM_PREF_KEYS]

// 时间线单行泳池最大泳道数：DB 缺省时的前端兜底值
export const TIMELINE_MAX_LANES_DEFAULT = 12

// AI 全局默认 provider：null = 未设置，走后端 is_default 兜底
export const AI_DEFAULT_PROVIDER_DEFAULT = { provider: null } as const
