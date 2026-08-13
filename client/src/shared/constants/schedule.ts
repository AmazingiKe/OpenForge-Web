/**
 * 预算驱动排期·策略常量（唯一住所）
 *
 * 职责: 集中维护「投入曲线」策略与里程碑段数护栏，供 scheduleByBudget 引擎注入。
 * 场景: 排期 Agent 面板 / 引擎单测共用；业务页面只 import、不再定义。
 * 可替换性: 曲线即「段数 → 相对权重数组」的纯函数，新增策略只加一条，不改引擎。
 */
import type { WeightCurveKey } from '@/shared/types';

/**
 * 投入曲线：给定里程碑段数 count → 生成相对权重数组。
 * 权重仅表达「各段占比关系」，绝对金额由 money.allocateByRemainder 闭合分摊。
 */
export const WEIGHT_CURVES: Record<WeightCurveKey, (count: number) => number[]> = {
  // 均摊：各段等权
  even: (count) => Array.from({ length: count }, () => 1),
  // 前重：首段最大，逐段递减（count, count-1, ..., 1）
  frontLoaded: (count) => Array.from({ length: count }, (_, i) => count - i),
  // 后重：末段最大，逐段递增（1, 2, ..., count）
  backLoaded: (count) => Array.from({ length: count }, (_, i) => i + 1),
};

/** 曲线选项列表（下拉/按钮组消费，选项住 constants） */
export const WEIGHT_CURVE_OPTIONS: { key: WeightCurveKey; label: string }[] = [
  { key: 'even', label: '均摊' },
  { key: 'frontLoaded', label: '前重' },
  { key: 'backLoaded', label: '后重' },
];

/** 里程碑段数：默认值与上下限护栏 */
export const MILESTONE_COUNT = {
  DEFAULT: 4,
  MIN: 1,
  MAX: 12,
} as const;

/** 里程碑默认命名前缀（无 i18n，硬编码中文；避免散落魔法串） */
export const MILESTONE_NAME_PREFIX = '阶段';
