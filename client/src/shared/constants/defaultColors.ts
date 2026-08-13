/**
 * 默认颜色常量（UI fallback 色）
 *
 * 用于：分类默认色、列表项默认色、图表网格线等无业务语义的 fallback 颜色
 * 不属于设计 Token 体系，作为独立常量管理
 */

export const DEFAULT_COLORS = {
  /** 分类/任务类型的默认色点 */
  categoryColor: '#9ca3af',
  /** 列表项/设置项的默认色点 */
  itemColor: '#808080',
  /** 图表网格线颜色 */
  gridLine: '#f3f4f6',
  /** 次级文字颜色 */
  textSecondary: '#6b7280',
} as const;
