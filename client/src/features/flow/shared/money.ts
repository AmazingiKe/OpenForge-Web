/**
 * 财务分制运算（唯一实现）
 * 职责: 一切金额计算先转「分」(整数)再运算，规避 JS 浮点尾差；对外仍以「元」进出。
 * 场景: 成本计算(costing)、财务引擎(financial-center/engine) 共用。
 * 可替换性: 纯数值无 React/date 依赖，可单测、可整体替换精度策略。
 */

/** 元 → 分(四舍五入到整数分) */
export const toCent = (val: number) => Math.round(val * 100);

/** 分 → 元 */
export const fromCent = (val: number) => val / 100;

/** 两值相加(分制,消除浮点尾差) */
export const safeAdd = (a: number, b: number) => fromCent(toCent(a) + toCent(b));

/** 多值求和(一次性分制累加,避免逐次 safeAdd 的中途误差) */
export const safeSum = (vals: number[]) => fromCent(vals.reduce((sum, v) => sum + toCent(v), 0));

/** 金额 × 系数(数量/天数/比率),结果 round 到分 */
export const safeMul = (amount: number, factor: number) => fromCent(Math.round(toCent(amount) * factor));

/**
 * 最大余数法分配: 把 total 按 weights 比例分到各桶，保证 Σ输出 === total(分制闭合)。
 * 场景: 营收预算切分到各季度时，消除「逐桶独立 round 导致各桶和 ≠ 总额」的分摊误差。
 */
export const allocateByRemainder = (total: number, weights: number[]): number[] => {
  const totalCent = toCent(total);
  const weightSum = weights.reduce((sum, w) => sum + w, 0);

  if (weightSum <= 0 || totalCent === 0) {
    return weights.map(() => 0);
  }

  // 各桶理想分值(分,含小数)
  const raw = weights.map((w) => (totalCent * w) / weightSum);
  const floors = raw.map((r) => Math.floor(r));
  const allocatedCent = floors.reduce((sum, f) => sum + f, 0);
  let remainder = totalCent - allocatedCent;

  // 按小数部分降序回填余数: 小数越大越优先 +1 分
  const order = raw
    .map((r, idx) => ({ idx, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac);

  const result = floors.slice();
  let k = 0;
  while (remainder > 0 && k < order.length) {
    result[order[k].idx] += 1;
    remainder -= 1;
    k += 1;
  }

  return result.map((cent) => fromCent(cent));
};
