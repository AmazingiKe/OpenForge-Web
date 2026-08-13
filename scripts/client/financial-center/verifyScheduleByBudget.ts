/**
 * scheduleByBudget 引擎验证脚本
 *
 * 职责: 项目无测试框架，此脚本以断言方式验证排期引擎的关键不变量。
 * 运行: 在 client 目录执行
 *   npx tsx --tsconfig tsconfig.json ../scripts/client/financial-center/verifyScheduleByBudget.ts
 */
import { differenceInDays, parseISO } from 'date-fns';
import { scheduleByBudget } from '@/features/flow/components/financial-center/engine/scheduleByBudget';
import type { ScheduleConstraints } from '@/shared/types';

let failed = 0;

const assert = (label: string, cond: boolean): void => {
  if (cond) {
    console.log(`  PASS  ${label}`);
  } else {
    console.log(`  FAIL  ${label}`);
    failed += 1;
  }
};

// 分制比较，规避浮点尾差
const centEq = (a: number, b: number): boolean => Math.round(a * 100) === Math.round(b * 100);
const sum = (vals: number[]): number => vals.reduce((s, v) => s + v, 0);

// ── 用例 1: 均摊，标准区间 ────────────────────────────────────────────────
{
  const total = 1_000_000;
  const c: ScheduleConstraints = { milestoneCount: 4, weightCurve: 'even', start: '2026-01-01', end: '2026-12-31' };
  const ms = scheduleByBudget(total, c);
  const totalDays = differenceInDays(parseISO(c.end), parseISO(c.start)) + 1;
  console.log('用例1 均摊:', ms.map((m) => `${m.name} ¥${m.amount} ${m.start}~${m.end}(${m.days}d)`));
  assert('段数 === 4', ms.length === 4);
  assert('Σamount === total（闭合）', centEq(sum(ms.map((m) => m.amount)), total));
  assert('Σdays === totalDays', sum(ms.map((m) => m.days)) === totalDays);
  assert('首段 start 对齐项目起', ms[0].start === c.start);
  assert('末段 end 对齐项目止', ms[ms.length - 1].end === c.end);
}

// ── 用例 2: 前重曲线，金额应递减 ──────────────────────────────────────────
{
  const total = 999_999.99; // 含尾差，考验闭合
  const c: ScheduleConstraints = { milestoneCount: 3, weightCurve: 'frontLoaded', start: '2026-03-01', end: '2026-08-31' };
  const ms = scheduleByBudget(total, c);
  console.log('用例2 前重:', ms.map((m) => `${m.name} ¥${m.amount}(w${m.weight})`));
  assert('Σamount === total（含尾差闭合）', centEq(sum(ms.map((m) => m.amount)), total));
  assert('前重: 首段金额 >= 末段', ms[0].amount >= ms[ms.length - 1].amount);
}

// ── 用例 3: 后重曲线，金额应递增 ──────────────────────────────────────────
{
  const total = 500_000;
  const c: ScheduleConstraints = { milestoneCount: 5, weightCurve: 'backLoaded', start: '2026-01-01', end: '2026-06-30' };
  const ms = scheduleByBudget(total, c);
  console.log('用例3 后重:', ms.map((m) => `${m.name} ¥${m.amount}`));
  assert('Σamount === total', centEq(sum(ms.map((m) => m.amount)), total));
  assert('后重: 首段金额 <= 末段', ms[0].amount <= ms[ms.length - 1].amount);
}

// ── 用例 4: 工期不足以承载段数，应收敛 ────────────────────────────────────
{
  const total = 10_000;
  const c: ScheduleConstraints = { milestoneCount: 8, weightCurve: 'even', start: '2026-01-01', end: '2026-01-03' }; // 仅 3 天
  const ms = scheduleByBudget(total, c);
  console.log('用例4 收敛:', ms.map((m) => `${m.name} ${m.start}~${m.end}`));
  assert('段数收敛到工期天数(3)', ms.length === 3);
  assert('每段至少 1 天', ms.every((m) => m.days >= 1));
  assert('Σamount === total', centEq(sum(ms.map((m) => m.amount)), total));
}

// ── 用例 5: 非法区间应抛错 ────────────────────────────────────────────────
{
  const c: ScheduleConstraints = { milestoneCount: 3, weightCurve: 'even', start: '2026-06-01', end: '2026-05-01' };
  let threw = false;
  try {
    scheduleByBudget(10_000, c);
  } catch {
    threw = true;
  }
  assert('end 早于 start 抛错', threw);
}

console.log(failed === 0 ? '\n✅ 全部通过' : `\n❌ ${failed} 项失败`);
process.exit(failed === 0 ? 0 : 1);
