/**
 * 预算驱动里程碑排期（唯一实现）
 *
 * 职责: 项目总成本 + 结构化约束 → 里程碑列表。
 *   - 金额: 走 money.allocateByRemainder，保证 Σamount === totalCost（分制闭合）。
 *   - 日期: 按同一组权重的累计边界切分项目区间，首段对齐 start、末段对齐 end。
 * 场景: 排期 Agent 面板消费本引擎；Agent 只做自然语言两端翻译，绝不自由计算金额。
 * 可替换性: 纯函数，无 React 依赖，可单测；曲线策略由 WEIGHT_CURVES 注入（机制/策略分离）。
 */
import { addDays, differenceInDays, format, parseISO } from 'date-fns';
import { allocateByRemainder } from '@/features/flow/shared/money';
import { WEIGHT_CURVES, MILESTONE_COUNT, MILESTONE_NAME_PREFIX } from '@/shared/constants/schedule';
import type { Milestone, ScheduleConstraints } from '@/shared/types';

// date-fns 输出模板（受控合法日期，无需项目版 parseISO 的空串兜底）
const DATE_PATTERN = 'yyyy-MM-dd';

/** 段数收敛：先夹到 [MIN, MAX]，再不超过总工期天数（保证每段至少 1 天） */
const resolveCount = (requested: number, totalDays: number): number => {
  let count = Math.round(requested);
  if (count < MILESTONE_COUNT.MIN) {
    count = MILESTONE_COUNT.MIN;
  }
  if (count > MILESTONE_COUNT.MAX) {
    count = MILESTONE_COUNT.MAX;
  }
  if (count > totalDays) {
    count = totalDays;
  }
  return count;
};

/**
 * 总成本按约束切成里程碑。
 * 护栏: end < start 视为非法输入，直接抛错（快失败，不静默兜底）。
 */
export const scheduleByBudget = (
  totalCost: number,
  constraints: ScheduleConstraints,
): Milestone[] => {
  const startDate = parseISO(constraints.start);
  const endDate = parseISO(constraints.end);
  const totalDays = differenceInDays(endDate, startDate) + 1;

  if (totalDays < 1) {
    throw new Error('scheduleByBudget: end 早于 start，区间非法');
  }

  const count = resolveCount(constraints.milestoneCount, totalDays);
  const weights = WEIGHT_CURVES[constraints.weightCurve](count);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  // 金额闭合分摊（唯一口径，与营收分摊同源）
  const amounts = allocateByRemainder(totalCost, weights);

  const milestones: Milestone[] = [];
  let prevBoundary = 0; // 上一段结束的天偏移（0-based，独占上界）
  let cumWeight = 0;

  for (let i = 0; i < count; i += 1) {
    cumWeight += weights[i];

    // 末段强制对齐项目终点，其余按累计权重比例定边界
    let boundary = 0;
    if (i === count - 1) {
      boundary = totalDays;
    } else {
      boundary = Math.round((cumWeight / totalWeight) * totalDays);
    }

    // 单调 + 每段至少 1 天护栏
    if (boundary <= prevBoundary) {
      boundary = prevBoundary + 1;
    }

    const startOffset = prevBoundary; // 段起（含）
    const endOffset = boundary - 1; // 段止（含）

    milestones.push({
      index: i,
      name: `${MILESTONE_NAME_PREFIX} ${i + 1}`,
      amount: amounts[i],
      weight: weights[i],
      start: format(addDays(startDate, startOffset), DATE_PATTERN),
      end: format(addDays(startDate, endOffset), DATE_PATTERN),
      days: endOffset - startOffset + 1,
    });

    prevBoundary = boundary;
  }

  return milestones;
};
