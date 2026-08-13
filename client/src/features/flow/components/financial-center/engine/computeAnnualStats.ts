import type { Project, User, UserRate, WorkUnitView } from '@/shared/types';
import { parseISO } from '@/shared/constants';
import { getYear, getQuarter } from 'date-fns';
import {
  startOfYear,
  endOfYear,
  setYear,
  isWithinInterval,
  startOfQuarter,
  endOfQuarter,
  toCent,
  fromCent,
  safeAdd,
  allocateByRemainder,
  getWorkUnitCost,
  getWorkUnitCostBreakdown,
} from '../utils';
import { amortizeBudgetToRange } from './amortize';
import { CHART_COLORS } from '@/shared/constants/chartColors';
import type { PeriodFilter, ViewRangeMode, TotalViewAnnualStats } from '../types';

/** 年度统计入参 */
export interface ComputeAnnualStatsInput {
  workUnitViews: WorkUnitView[];
  projects: Project[];
  users: User[];
  userRates: UserRate[];
  currentYear: number;
  currentQuarter: PeriodFilter;
  viewRangeMode: ViewRangeMode;
}

/** 单季度统计（仅保留被消费字段：营收 + 总成本） */
export interface QuarterStat {
  revenue: number;
  cost: number;
}

export interface AnnualStatsResult extends TotalViewAnnualStats {
  quarters: QuarterStat[];
}

/**
 * 职责: 按季度（单年 4 / 跨年 8）摊销营收并累加成本，产出柱状图数据。
 * 场景: 总资金走向视图的年度趋势图与经营阶段判断。
 * 可替换性: 纯函数，营收摊销与季度映射逻辑可独立替换/单测。
 */
export function computeAnnualStats(input: ComputeAnnualStatsInput): AnnualStatsResult {
  const { workUnitViews, projects, users, userRates, currentYear, currentQuarter, viewRangeMode } =
    input;

  const targetYear = currentYear;
  const startYear = viewRangeMode === 'combined' ? targetYear - 1 : targetYear;

  const yearStart = startOfYear(setYear(new Date(), startYear));
  const yearEnd = endOfYear(setYear(new Date(), targetYear));

  const quartersCount = viewRangeMode === 'combined' ? 8 : 4;
  const quarters: QuarterStat[] = Array.from({ length: quartersCount }).map(() => ({
    revenue: 0,
    cost: 0,
  }));

  // 日期 → 季度索引（0-3 或 0-7）
  const getQIndex = (date: Date) => {
    const y = getYear(date);
    const q = getQuarter(date); // 1-4
    if (viewRangeMode === 'single') {
      return y === currentYear ? q - 1 : -1;
    }
    if (y === currentYear - 1) {
      return q - 1; // 0-3
    }
    if (y === currentYear) {
      return q - 1 + 4; // 4-7
    }
    return -1;
  };

  // 季度边界（idx → [qStart, qEnd]）
  const quarterBounds = (idx: number) => {
    let qYear = currentYear;
    let qNum = idx + 1; // 1-4
    if (viewRangeMode === 'combined') {
      qYear = idx < 4 ? currentYear - 1 : currentYear;
      qNum = (idx % 4) + 1;
    }
    const anchor = new Date(qYear, (qNum - 1) * 3, 1);
    return { qStart: startOfQuarter(anchor), qEnd: endOfQuarter(anchor) };
  };

  // 营收: 项目预算按工期摊销到各季度（含归档项目）
  // 闭合: 各季度精确摊销作权重，按窗内总额最大余数法分配，保证 Σ各季度 === 项目窗内摊销额
  projects.forEach((project) => {
    if (!project.startDate || !project.deliveryDate) {
      return;
    }

    const pStart = parseISO(project.startDate);
    const pEnd = parseISO(project.deliveryDate);
    const budget = project.budget || 0;

    const quarterWeights = quarters.map((_q, idx) => {
      const { qStart, qEnd } = quarterBounds(idx);
      return amortizeBudgetToRange(budget, pStart, pEnd, qStart, qEnd);
    });
    const windowTotal = amortizeBudgetToRange(budget, pStart, pEnd, yearStart, yearEnd);

    const allocated = allocateByRemainder(windowTotal, quarterWeights);
    allocated.forEach((rev, idx) => {
      quarters[idx].revenue = safeAdd(quarters[idx].revenue, rev);
    });
  });

  // 成本: 按时间段（或 createdAt 回退）落入区间，仅累加项目级总成本
  const range = { start: yearStart, end: yearEnd };
  const filteredWorkUnits = workUnitViews.filter((wuv) => {
    if (wuv.timeSpans.length > 0) {
      return wuv.timeSpans.some(({ span }) => isWithinInterval(parseISO(span.startAt), range));
    }
    return isWithinInterval(parseISO(wuv.unit.createdAt), range);
  });

  filteredWorkUnits.forEach((wuv) => {
    if (!wuv.unit.projectId) {
      return;
    }

    // 人力类逐段归属：每段成本计入该段开始日所在季度，跨季多段任务分落各季
    const breakdown = getWorkUnitCostBreakdown(wuv, users, userRates);
    if (breakdown.length > 0) {
      breakdown.forEach((item) => {
        const idx = getQIndex(parseISO(item.startAt));
        if (idx < 0 || idx >= quartersCount) {
          return;
        }
        quarters[idx].cost = fromCent(toCent(quarters[idx].cost) + toCent(item.cost));
      });
      return;
    }

    // 外包/额外（金额不依附时间段）：按最早段开始日或 createdAt 归属
    let date: Date;
    if (wuv.timeSpans.length > 0) {
      date = parseISO(wuv.timeSpans[0].span.startAt);
    } else {
      date = parseISO(wuv.unit.createdAt);
    }
    const idx = getQIndex(date);
    if (idx < 0 || idx >= quartersCount) {
      return;
    }
    const { actual } = getWorkUnitCost(wuv, users, userRates);
    quarters[idx].cost = fromCent(toCent(quarters[idx].cost) + toCent(actual));
  });

  const totalRevenue = quarters.reduce((sum, q) => safeAdd(sum, q.revenue), 0);

  // H1/H2（当前年）
  const currentYearStartIndex = viewRangeMode === 'combined' ? 4 : 0;
  const h1Revenue = safeAdd(
    quarters[currentYearStartIndex]?.revenue || 0,
    quarters[currentYearStartIndex + 1]?.revenue || 0
  );
  const h2Revenue = safeAdd(
    quarters[currentYearStartIndex + 2]?.revenue || 0,
    quarters[currentYearStartIndex + 3]?.revenue || 0
  );

  // 柱状图高亮配色
  const getFillColor = (idx: number) => {
    if (viewRangeMode === 'combined') {
      return idx < 4 ? CHART_COLORS.muted : CHART_COLORS.income;
    }
    const qNum = idx + 1;
    const isSelected =
      currentQuarter === 'all' ||
      currentQuarter === qNum ||
      (currentQuarter === 'H1' && (qNum === 1 || qNum === 2)) ||
      (currentQuarter === 'H2' && (qNum === 3 || qNum === 4));
    return isSelected ? CHART_COLORS.income : '#d1fae5';
  };

  const chartData = quarters.map((val, idx) => {
    let label = `Q${idx + 1}`;
    if (viewRangeMode === 'combined') {
      const y = idx < 4 ? currentYear - 1 : currentYear;
      const q = (idx % 4) + 1;
      label = `${y} Q${q}`;
    }
    return {
      name: label,
      revenue: val.revenue,
      fill: getFillColor(idx),
      isPrevYear: viewRangeMode === 'combined' && idx < 4,
    };
  });

  return {
    total: totalRevenue,
    h1: h1Revenue,
    h2: h2Revenue,
    quarters,
    chartData,
  };
}
