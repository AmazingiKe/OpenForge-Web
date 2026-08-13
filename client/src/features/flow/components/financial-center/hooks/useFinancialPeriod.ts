import { useMemo, useState } from 'react';
import { getYear, getQuarter, getMonth } from 'date-fns';
import { computeDateRange, computeMonthsInQuarter } from '../engine/dateRange';
import type { PeriodFilter, ViewRangeMode } from '../types';

/**
 * 职责: 集中管理总资金视图的时间控制状态（年/季/月/跨年），并派生数据区间。
 * 场景: FinancialCenter 总资金走向 Tab 的时间筛选。
 * 可替换性: 状态与派生解耦，区间算法委托 engine/dateRange，可独立替换。
 */
export function useFinancialPeriod() {
  const today = useMemo(() => new Date(), []);

  const [currentYear, setCurrentYear] = useState(() => getYear(today));
  const [currentQuarter, setCurrentQuarter] = useState<PeriodFilter>(() => getQuarter(today));
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>(() => getMonth(today));
  const [viewRangeMode, setViewRangeMode] = useState<ViewRangeMode>('single');

  const dateRange = useMemo(
    () => computeDateRange({ currentYear, currentQuarter, selectedMonth, viewRangeMode }),
    [currentYear, currentQuarter, selectedMonth, viewRangeMode]
  );

  const monthsInQuarter = useMemo(
    () => computeMonthsInQuarter(currentYear, currentQuarter),
    [currentYear, currentQuarter]
  );

  const todayQuarter = useMemo(() => getQuarter(today), [today]);

  return {
    // 状态
    currentYear,
    currentQuarter,
    selectedMonth,
    viewRangeMode,
    // setters
    setCurrentYear,
    setCurrentQuarter,
    setSelectedMonth,
    setViewRangeMode,
    // 派生
    dateRange,
    monthsInQuarter,
    todayQuarter,
  };
}
