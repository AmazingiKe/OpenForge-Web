/**
 * 图表数据色常量（语义颜色，非设计系统 Token）
 *
 * 这些颜色用于表示数据图表中的特定语义：
 * - 收益、预算、数据状态等
 * - 不属于 UI 设计系统，因此不进 Token 体系
 * - 值是固定的、与设计无关的实际颜色值
 */

export const CHART_COLORS = {
  // 基础数据色
  income: '#10b981',   // 收益：Emerald-500
  budget: '#f59e0b',   // 预算：Amber-500
  primary: '#3b82f6',  // 主要数据：Blue-500
  accent: '#8b5cf6',   // 强调：Violet-500
  danger: '#f43f5e',   // 风险：Rose-500
  purple: '#a855f7',   // 紫色数据：Purple-500
  muted: '#94a3b8',    // 辅助刻度：Slate-400
  grid: '#f1f5f9',     // 网格线：Slate-100

  // 任务/工作状态色
  tasks: '#6366f1',    // 任务总数：Indigo-500
  completed: '#10b981', // 已完成：Emerald-500
  relaxed: '#10b981',  // 舒缓：Emerald-500
  busy: '#3b82f6',     // 正常：Blue-500
  efficient: '#a855f7', // 高效：Purple-500
  crunch: '#ef4444',   // 过载：Red-500

  // 成本分类色
  production: '#3b82f6',  // 制作：Blue-500
  outsource: '#a855f7',   // 外包：Purple-500
  internal: '#10b981',    // 内部：Emerald-500
  extra: '#f59e0b',       // 额外：Amber-500

  // 支出归属色（项目维度）
  nonProject: '#64748b',  // 非项目消耗（公司级运营侵蚀）：Slate-500，比 muted 深以示强调
} as const;

/**
 * 成本热度梯度：浅蓝→深蓝，供 treemap 等按数值连续上色（成本越高越深）
 * （镜头成本占比 treemap / 未来任何「值越大越深」的热力块）
 */
export const COST_HEAT_GRADIENT = [
  '#dbeafe', '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1e40af',
] as const;

/**
 * 分类调色板：用于「项目构成」等需给任意多个离散类目上色的图表
 * （文件类型分布 / 子目录占比 / 目录树 sunburst）。按索引循环取色。
 */
export const COMPOSITION_PALETTE = [
  '#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#f43f5e',
  '#06b6d4', '#a855f7', '#84cc16', '#ec4899', '#f97316',
  '#14b8a6', '#6366f1', '#eab308', '#ef4444', '#22d3ee',
] as const;

/** pickPaletteColor 按索引循环取分类色。 */
export function pickPaletteColor(index: number): string {
  return COMPOSITION_PALETTE[index % COMPOSITION_PALETTE.length];
}
