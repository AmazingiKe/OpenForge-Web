/**
 * StatusPanel 纯工具函数
 * 职责：日期、负荷计算、分类等无副作用函数
 */

import { addDays } from 'date-fns';
import { Coffee, Smile, Zap, Rocket } from 'lucide-react';
import type { WorkUnitView } from '@/shared/types';
import { LOAD_THRESHOLDS, STATUS_TYPES } from './constants';
import type { TeamMemberStatus, UserVitality } from './types';

/** 当天 0 点 */
export const startOfDay = (d: Date): Date => {
  const newDate = new Date(d);
  newDate.setHours(0, 0, 0, 0);
  return newDate;
};

/** 当月 1 号 0 点 */
export const startOfMonth = (date: Date): Date => {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
};

/** 周起始日 0 点（默认周日，可配 weekStartsOn: 1 为周一） */
export const startOfWeek = (date: Date, options?: { weekStartsOn?: number }): Date => {
  const d = new Date(date);
  const day = d.getDay();
  const weekStartsOn = options?.weekStartsOn ?? 0;
  const diff = (day < weekStartsOn ? 7 : 0) + day - weekStartsOn;
  d.setDate(d.getDate() - diff);
  d.setHours(0, 0, 0, 0);
  return d;
};

/** 数值钳制 */
export const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

/**
 * 判断任务是否与选中周有交集（跨周任务也会被正确计入）
 */
export const overlapsWeek = (
  taskStart: Date,
  taskEndExclusive: Date,
  weekStart: Date,
  weekEndExclusive: Date
): boolean => {
  return taskStart < weekEndExclusive && taskEndExclusive > weekStart;
};

/** 日期差（天） */
export const daysDiff = (a: Date, b: Date): number =>
  (a.getTime() - b.getTime()) / (1000 * 3600 * 24);

/** 任务视图开始时间（1:N 聚合：最早段的开始，禁止只看 timeSpans[0]） */
export const getViewStartDate = (view: WorkUnitView): string => {
  let min = '';
  (view.timeSpans ?? []).forEach((ts) => {
    const startAt = ts?.span?.startAt;
    if (!startAt) return;
    if (!min || startAt < min) min = startAt;
  });
  return min;
};

/** 任务视图结束时间（1:N 聚合：最晚段的结束） */
export const getViewEndDate = (view: WorkUnitView): string => {
  let max = '';
  (view.timeSpans ?? []).forEach((ts) => {
    const endAt = ts?.span?.endAt;
    if (!endAt) return;
    if (!max || endAt > max) max = endAt;
  });
  return max;
};

/** 任务时长（天）：逐段求和，最少 0.5；无任何时间段返回 1 */
export const getTaskDuration = (view: WorkUnitView): number => {
  let total = 0;
  (view.timeSpans ?? []).forEach((ts) => {
    const startAt = ts?.span?.startAt;
    const endAt = ts?.span?.endAt;
    if (!startAt || !endAt) return;
    const diff = (new Date(endAt).getTime() - new Date(startAt).getTime()) / (1000 * 3600 * 24);
    if (diff > 0) total += diff;
  });
  if (total > 0) return Math.max(0.5, total);
  return 1;
};

/** 该日是否落在任务任意时间段内（日粒度，含段首尾日；段间空档返回 false） */
export const isViewActiveOnDay = (view: WorkUnitView, dayStart: Date): boolean => {
  return (view.timeSpans ?? []).some((ts) => {
    const startAt = ts?.span?.startAt;
    const endAt = ts?.span?.endAt;
    if (!startAt || !endAt) return false;
    const spanStartDay = startOfDay(new Date(startAt));
    const spanEndDay = startOfDay(new Date(endAt));
    return dayStart >= spanStartDay && dayStart <= spanEndDay;
  });
};

/** 任务任意时间段与 [rangeStart, rangeEndExclusive) 是否有交集（日粒度；段间空档不算） */
export const overlapsAnySpan = (
  view: WorkUnitView,
  rangeStart: Date,
  rangeEndExclusive: Date
): boolean => {
  return (view.timeSpans ?? []).some((ts) => {
    const startAt = ts?.span?.startAt;
    const endAt = ts?.span?.endAt;
    if (!startAt || !endAt) return false;
    const spanStartDay = startOfDay(new Date(startAt));
    const spanEndExclusive = addDays(startOfDay(new Date(endAt)), 1);
    return spanStartDay < rangeEndExclusive && spanEndExclusive > rangeStart;
  });
};

/** 根据分类返回活力展示配置 */
export const getVitality = (
  classification: TeamMemberStatus['classification'],
  _avgLoad: number
): UserVitality => {
  switch (classification) {
    case 'Relaxed':
      return {
        label: STATUS_TYPES.LOW,
        icon: Coffee,
        color: 'text-emerald-500',
        bg: 'bg-emerald-50 dark:bg-emerald-900/20',
        mood: 'Relaxed',
      };
    case 'Loaded':
      return {
        label: STATUS_TYPES.NORMAL,
        icon: Smile,
        color: 'text-blue-500',
        bg: 'bg-blue-50 dark:bg-blue-900/20',
        mood: 'Normal',
      };
    case 'Efficient':
      return {
        label: STATUS_TYPES.HIGH,
        icon: Zap,
        color: 'text-purple-500',
        bg: 'bg-purple-50 dark:bg-purple-900/20',
        mood: 'Efficient',
      };
    case 'Overloaded':
    default:
      return {
        label: STATUS_TYPES.EPIC,
        icon: Rocket,
        color: 'text-rose-500',
        bg: 'bg-rose-50 dark:bg-rose-900/20',
        mood: 'Crunch',
      };
  }
};

/** 根据周负荷分类：Relaxed / Loaded / Overloaded / Efficient */
export const classifyWeekLoad = (
  weekLoad: number[]
): {
  classification: TeamMemberStatus['classification'];
  idleDays: number;
  activeDays: number;
  avg: number;
  peak: number;
  highDays: number;
  overDays: number;
} => {
  const wd = weekLoad.slice(0, 5);
  const idleDays = wd.filter((v) => v <= 0.01).length;
  const activeDays = wd.length - idleDays;
  const avg = wd.reduce((a, b) => a + b, 0) / (wd.length || 1);
  const peak = Math.max(...wd, 0);
  const highDays = wd.filter((v) => v >= LOAD_THRESHOLDS.HEALTHY).length;
  const overDays = wd.filter((v) => v >= LOAD_THRESHOLDS.HIGH).length;

  let classification: TeamMemberStatus['classification'];

  if (idleDays >= 3) classification = 'Relaxed';
  else if (overDays >= 2 || avg >= 1.45 || (peak >= 1.7 && avg >= 1.25))
    classification = 'Overloaded';
  else if (activeDays >= 4 && highDays >= 2 && overDays <= 1 && avg >= 0.95)
    classification = 'Efficient';
  else classification = 'Loaded';

  return {
    classification,
    idleDays,
    activeDays,
    avg,
    peak,
    highDays,
    overDays,
  };
};
