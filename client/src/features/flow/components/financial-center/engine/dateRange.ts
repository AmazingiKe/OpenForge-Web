import { addDays, getMonth } from 'date-fns';
import {
  startOfYear,
  endOfYear,
  setYear,
  startOfMonth,
  endOfMonth,
  startOfQuarterDate,
  endOfQuarterDate,
} from '../utils';
import type { PeriodFilter, ViewRangeMode } from '../types';

export interface DateRange {
  start: Date;
  end: Date;
}

export interface ComputeDateRangeInput {
  currentYear: number;
  currentQuarter: PeriodFilter;
  selectedMonth: number | 'all';
  viewRangeMode: ViewRangeMode;
}

/**
 * 职责: 由年/季/月/跨年模式解析出实际数据过滤区间。
 * 场景: 总资金走向视图的所有区间聚合（computeFinancials 入参）。
 * 可替换性: 纯函数，区间口径单点可改。
 */
export function computeDateRange(input: ComputeDateRangeInput): DateRange {
  const { currentYear, currentQuarter, selectedMonth, viewRangeMode } = input;

  const baseDate = new Date();
  baseDate.setFullYear(currentYear);
  baseDate.setHours(0, 0, 0, 0);

  let start: Date;
  let end: Date;

  if (viewRangeMode === 'combined') {
    // 跨年: 强制区间为 去年 1/1 ~ 今年 12/31（忽略季月细分）
    start = startOfYear(setYear(baseDate, currentYear - 1));
    end = endOfYear(baseDate);
    return { start, end };
  }

  // 单年模式
  if (currentQuarter === 'all') {
    start = startOfYear(baseDate);
    end = endOfYear(baseDate);
  } else if (currentQuarter === 'H1') {
    start = startOfYear(baseDate);
    end = new Date(currentYear, 5, 30, 23, 59, 59);
  } else if (currentQuarter === 'H2') {
    start = new Date(currentYear, 6, 1, 0, 0, 0);
    end = endOfYear(baseDate);
  } else {
    const qDate = new Date(baseDate);
    qDate.setMonth((currentQuarter - 1) * 3);
    start = startOfQuarterDate(qDate);
    end = endOfQuarterDate(qDate);
  }

  if (selectedMonth !== 'all') {
    const mDate = new Date(baseDate);
    mDate.setMonth(selectedMonth);
    start = startOfMonth(mDate);
    end = endOfMonth(mDate);
  }

  return { start, end };
}

/**
 * 职责: 计算当前季度/半年/全年下应展示的月份索引列表。
 * 场景: 总资金走向视图的月份快捷筛选按钮。
 * 可替换性: 纯函数。
 */
export function computeMonthsInQuarter(currentYear: number, currentQuarter: PeriodFilter): number[] {
  if (currentQuarter === 'all') {
    return Array.from({ length: 12 }, (_, i) => i);
  }
  if (currentQuarter === 'H1') {
    return [0, 1, 2, 3, 4, 5];
  }
  if (currentQuarter === 'H2') {
    return [6, 7, 8, 9, 10, 11];
  }

  const base = new Date();
  base.setFullYear(currentYear);
  base.setMonth((currentQuarter - 1) * 3);
  base.setHours(0, 0, 0, 0);

  const months: number[] = [];
  for (let i = 0; i < 3; i++) {
    const m = addDays(startOfQuarterDate(base), i * 32); // 粗跳到下个月
    months.push(getMonth(m));
  }
  return months.sort((a, b) => a - b);
}
