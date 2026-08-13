import type { Project } from '@/shared/types';

// 逐段成本计算唯一实现住 features/flow/shared/costing，此处 re-export 保持引擎层 import 路径稳定
export { getWorkUnitCost, getWorkUnitCostBreakdown } from '@/features/flow/shared/costing';
export type { WorkUnitSpanCost } from '@/features/flow/shared/costing';

// ----------------------------------------------------------------------
// 日期辅助（补足 date-fns 未导出的能力）
// ----------------------------------------------------------------------

export const setYear = (date: Date, year: number) => {
  const newDate = new Date(date);
  newDate.setFullYear(year);
  return newDate;
};

export const isWithinInterval = (date: Date, interval: { start: Date; end: Date }) => {
  return date.getTime() >= interval.start.getTime() && date.getTime() <= interval.end.getTime();
};

export const startOfYear = (date: Date) => new Date(date.getFullYear(), 0, 1, 0, 0, 0, 0);
export const endOfYear = (date: Date) => new Date(date.getFullYear(), 11, 31, 23, 59, 59, 999);

export const startOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
export const endOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);

export const startOfQuarter = (date: Date) => {
  const newDate = new Date(date);
  const currentMonth = newDate.getMonth();
  const quarterMonth = Math.floor(currentMonth / 3) * 3;
  newDate.setMonth(quarterMonth, 1);
  newDate.setHours(0, 0, 0, 0);
  return newDate;
};

export const endOfQuarter = (date: Date) => {
  const newDate = startOfQuarter(date);
  newDate.setMonth(newDate.getMonth() + 3);
  newDate.setDate(0);
  newDate.setHours(23, 59, 59, 999);
  return newDate;
};

export const startOfQuarterDate = (date: Date) => startOfQuarter(date);
export const endOfQuarterDate = (date: Date) => endOfQuarter(date);

// ----------------------------------------------------------------------
// 颜色与数值展示
// ----------------------------------------------------------------------

export const getColorHex = (colorName: string) => {
  const colors: Record<string, string> = {
    pink: '#ec4899',
    indigo: '#6366f1',
    blue: '#3b82f6',
    emerald: '#10b981',
    purple: '#a855f7',
    amber: '#f59e0b',
    cyan: '#06b6d4',
    gray: '#9ca3af',
  };
  return colors[colorName] || colors['gray'];
};

// ----------------------------------------------------------------------
// 财务精度（分制运算）—— 唯一实现住 features/flow/shared/money，此处 re-export 保持引擎层 import 路径稳定
// ----------------------------------------------------------------------

export { toCent, fromCent, safeAdd, safeSum, safeMul, allocateByRemainder } from '@/features/flow/shared/money';

export const formatCurrency = (val: number) => {
  return `¥${(val / 10000).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}w`;
};

export const getProjectHue = (p: Project | undefined) => {
  if (!p) return 0;
  let hash = 0;
  const str = (p.code || '') + p.name;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash % 360);
};

export const formatPercent = (val: number) => `${val.toFixed(1)}%`;
