/**
 * 营收摊销（唯一实现）
 * 职责: 项目预算按「工期与目标区间的重叠天数」线性摊销，返回精确营收额(不取整)。
 * 场景: computeFinancials(单区间) 与 computeAnnualStats(切季度) 共用同一口径，避免两份摊销逻辑漂移。
 * 可替换性: 取整/闭合交由调用方(money.allocateByRemainder)，本函数只产精确值。
 */
import { differenceInDays } from 'date-fns';

/**
 * 预算在 [rangeStart, rangeEnd] 内的精确摊销额。
 * 无重叠返回 0；总工期至少按 1 天计，避免除零。
 */
export const amortizeBudgetToRange = (
  budget: number,
  projStart: Date,
  projEnd: Date,
  rangeStart: Date,
  rangeEnd: Date
): number => {
  const overlapStart = projStart > rangeStart ? projStart : rangeStart;
  const overlapEnd = projEnd < rangeEnd ? projEnd : rangeEnd;

  if (overlapStart > overlapEnd) {
    return 0;
  }

  const totalDuration = Math.max(1, differenceInDays(projEnd, projStart) + 1);
  const days = differenceInDays(overlapEnd, overlapStart) + 1;

  if (days <= 0) {
    return 0;
  }

  return budget * (days / totalDuration);
};
