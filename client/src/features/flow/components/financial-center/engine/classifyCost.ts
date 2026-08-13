import type { WorkUnitView } from '@/shared/types';
import { isOutsourceDetail, isExtraDetail } from '@/shared/types';

/** 四类成本桶 */
export type CostBucket = 'labor' | 'outsource' | 'general' | 'extra';

// detailTableCode → 成本桶（表驱动，唯一映射；禁止 includes 字符串硬匹配）
const CODE_TO_BUCKET: Record<string, CostBucket> = {
  OUTSOURCE: 'outsource',
  EXTRA: 'extra',
  INTERNAL: 'general',
  PRODUCTION: 'labor',
};

/**
 * 职责: 把一个工作单元归到四类成本桶之一。
 * 场景: 总资金 / 项目资金所有成本汇总的统一归类入口，口径单点可控。
 * 可替换性: 调整归类规则只需改 CODE_TO_BUCKET 或本函数，调用方不感知。
 *
 * 优先级（沿用 getWorkUnitCost 既有口径）:
 *   1. kind.detailTableCode —— 结构化字段，主依据
 *   2. detail 类型守卫 —— 旧数据兼容回退
 *   3. 默认 labor（人力）
 */
export function classifyCost(wuv: WorkUnitView): CostBucket {
  const code = wuv.kind?.detailTableCode;
  if (code && CODE_TO_BUCKET[code]) {
    return CODE_TO_BUCKET[code];
  }

  // 回退 1: detail 类型守卫（结构化，最稳）
  if (wuv.detail && isOutsourceDetail(wuv.detail)) {
    return 'outsource';
  }
  if (wuv.detail && isExtraDetail(wuv.detail)) {
    return 'extra';
  }

  // 回退 2: detail.type 字符串（兼容旧数据 INTERNAL / PRODUCTION 等无 kind 的情况）
  const detailType = (wuv.detail as { type?: string } | null | undefined)?.type;
  if (detailType && CODE_TO_BUCKET[detailType]) {
    return CODE_TO_BUCKET[detailType];
  }

  return 'labor';
}

/** 公司级（无 projectId）成本桶：仅人力 / 事务 / 额外，无外包维度 */
export type CompanyCostBucket = 'labor' | 'general' | 'extra';

/**
 * 职责: 公司级（非项目）工作单元归类。
 * 场景: 总资金汇总中分离公司级管理性支出。
 * 可替换性: 与 classifyCost 并列的独立策略——公司级默认落 general（与项目级默认 labor 不同），故单独成函数而非复用。
 */
export function classifyCompanyCost(wuv: WorkUnitView): CompanyCostBucket {
  const code = wuv.kind?.detailTableCode;
  const detailType = (wuv.detail as { type?: string } | null | undefined)?.type;

  if (code === 'EXTRA' || detailType === 'EXTRA') {
    return 'extra';
  }
  if (code === 'PRODUCTION' || detailType === 'PRODUCTION') {
    return 'labor';
  }
  return 'general';
}
