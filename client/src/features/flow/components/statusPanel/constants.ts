/**
 * StatusPanel 设计规范常量
 */

/** 负荷阈值：低/健康/高 */
export const LOAD_THRESHOLDS = {
  LOW: 0.6,
  HEALTHY: 1.1,
  HIGH: 1.5,
} as const;

/** 星期中文 */
export const WEEK_DAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export const STATUS_TYPES = {
  LOW: "喝咖啡",
  NORMAL: "冲冲冲",
  HIGH: "猛猛冲",
  EPIC: "爆肝中"
} as const;