/**
 * 工作单元逐段成本计算（唯一实现）
 * 职责: 人力类成本按时间段逐段计费——每段天数 × 执行人在该段开始日的费率（ADR-0012 公式）；
 *       外包/额外走明细金额（quantity × unitPrice / amount）
 * 场景: 财务中心引擎、任务面板成本列/汇总/排序/搜索、年度统计季度归属
 * 可替换性: 计费口径变更只改此处；天数一律来自 shared/time 槽位制（ADR-0014），
 *           分担功能落地时执行人改读 link.assigneeId ?? unit.assigneeId
 */
import type { User, UserRate, WorkUnitView } from '@/shared/types';
import { isOutsourceDetail, isExtraDetail } from '@/shared/types';
import { getRateForDate } from '@/shared/constants';
import { spanDaysFromIso } from '@/shared/time';
import { safeMul, safeSum } from './money';

/** 单个时间段的计费明细 */
export interface WorkUnitSpanCost {
  spanId: string;
  /** 该段开始时刻（费率查询日，也是季度/期间归属依据） */
  startAt: string;
  days: number;
  rate: number;
  cost: number;
}

/** 人力类（PRODUCTION/INTERNAL）逐段计费明细；外包/额外不依附时间段，返回空数组 */
export const getWorkUnitCostBreakdown = (
  workUnitView: WorkUnitView,
  users: User[],
  userRates: UserRate[]
): WorkUnitSpanCost[] => {
  const { unit, detail, timeSpans, assignee, kind } = workUnitView;
  const detailCode = kind?.detailTableCode;

  if (detailCode === 'OUTSOURCE' || (detail && isOutsourceDetail(detail))) return [];
  if (detailCode === 'EXTRA' || (detail && isExtraDetail(detail))) return [];

  const user = assignee || (unit.assigneeId ? users.find((u) => u.id === unit.assigneeId) : null);
  if (!user || timeSpans.length === 0) return [];

  return timeSpans.map(({ span }) => {
    // 工期按时间段真实跨度计（休息日已由时间线手动裁剪，不再二次自动剔除）
    const days = spanDaysFromIso(span.startAt, span.endAt);
    const rate = getRateForDate(user, span.startAt, userRates);
    return {
      spanId: span.id,
      startAt: span.startAt,
      days,
      rate,
      // 逐段成本 round 到分，消除 天数 × 费率 的浮点尾差
      cost: safeMul(rate, days),
    };
  });
};

/** 根据 WorkUnitView 计算工时/外包/额外成本（人力类 = 逐段明细求和） */
export const getWorkUnitCost = (
  workUnitView: WorkUnitView,
  users: User[],
  userRates: UserRate[]
) => {
  const { detail, kind } = workUnitView;
  const detailCode = kind?.detailTableCode;

  // 1. Check for Outsource (via Code or Type)
  if (detailCode === 'OUTSOURCE' || (detail && isOutsourceDetail(detail))) {
    const d = detail as any;
    const cost = safeMul(d?.unitPrice || 0, d?.quantity || 0);
    return { actual: cost, planned: cost, isOutsource: true };
  }

  // 2. Check for Extra (via Code or Type)
  if (detailCode === 'EXTRA' || (detail && isExtraDetail(detail))) {
    const d = detail as any;
    // Support both amount field and quantity * unitPrice calculation
    // Backend may return amount directly for compatibility with old data
    let cost = 0;
    if (d?.amount != null && d.amount !== undefined) {
      cost = d.amount;
    } else {
      cost = safeMul(d?.unitPrice || 0, d?.quantity || 1);
    }
    return { actual: cost, planned: cost, isOutsource: false };
  }

  // 3. Default / Production / Internal -> 逐段计费求和(分制累加)
  const breakdown = getWorkUnitCostBreakdown(workUnitView, users, userRates);
  const actual = safeSum(breakdown.map((item) => item.cost));
  const planned = actual;

  return { actual, planned, isOutsource: false };
};
