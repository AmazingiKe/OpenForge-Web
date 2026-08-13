/**
 * 半天颗粒度工期计算（唯一实现，ADR-0014）
 * 职责：时间段（单元闭区间）的工期天数计算——自然日版与工作日版；公式只有「单元数 × 0.5」一条
 * 场景：成本计费、报价工期、项目卡人天、负荷统计的天数全部来源于此
 * 可替换性：休息日来源由调用方注入 Set<'YYYY-MM-DD'>（机制/策略分离）；
 *           颗粒度升级只随 SLOTS_PER_DAY 联动，本文件算法零改动
 */
import { SLOTS_PER_DAY, type HalfDayPoint } from './types';
import { decodeSpanEnd, decodeSpanStart } from './codec';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** 'YYYY-MM-DD' → UTC 天序号（纯 UTC 计算，无本地时区参与） */
function dayNumberOf(date: string): number {
  return Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  ) / MS_PER_DAY;
}

/** UTC 天序号 → 'YYYY-MM-DD' */
function dateOfDayNumber(dayNumber: number): string {
  const d = new Date(dayNumber * MS_PER_DAY);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 是否周末（按 UTC 星期判定，与暗号日期同基准） */
function isWeekendDay(dayNumber: number): boolean {
  const weekday = new Date(dayNumber * MS_PER_DAY).getUTCDay();
  return weekday === 0 || weekday === 6;
}

/** 全局单元序号：unitIndex = UTC 天序号 × 每日槽数 + 槽位 */
export function unitIndex(point: HalfDayPoint): number {
  return dayNumberOf(point.date) * SLOTS_PER_DAY + point.slot;
}

/** 全局单元序号 → 时间单元（unitIndex 的逆运算） */
export function pointFromUnitIndex(index: number): HalfDayPoint {
  const dayNumber = Math.floor(index / SLOTS_PER_DAY);
  const slot = (index - dayNumber * SLOTS_PER_DAY) as HalfDayPoint['slot'];
  return { date: dateOfDayNumber(dayNumber), slot };
}

/** 单元平移：拖拽/切割等按单元步进的运算入口（deltaUnits 为整数，负数向前） */
export function shiftHalfDayPoint(point: HalfDayPoint, deltaUnits: number): HalfDayPoint {
  return pointFromUnitIndex(unitIndex(point) + deltaUnits);
}

/** 闭区间单元数：起止单元都含；止早于起视为空段返回 0 */
export function spanUnits(start: HalfDayPoint, end: HalfDayPoint): number {
  const count = unitIndex(end) - unitIndex(start) + 1;
  if (count < 0) {
    return 0;
  }
  return count;
}

/** 自然日工期（天）= 单元数 × 0.5 */
export function spanDays(start: HalfDayPoint, end: HalfDayPoint): number {
  return spanUnits(start, end) / SLOTS_PER_DAY;
}

/** 自然日工期（天）——直接消费存储时刻的便捷重载 */
export function spanDaysFromIso(startAt: string, endAt: string): number {
  return spanDays(decodeSpanStart(startAt), decodeSpanEnd(endAt));
}

/**
 * 工作日工期（天）：逐日取该日落入区间的单元数，跳过周末与注入的休息日
 * offDays：调用方注入的休息日集合（法定假/公司假），缺省只排周末
 */
export function spanWorkingDays(
  start: HalfDayPoint,
  end: HalfDayPoint,
  offDays?: Set<string>,
): number {
  const startIdx = unitIndex(start);
  const endIdx = unitIndex(end);
  if (endIdx < startIdx) {
    return 0;
  }
  const firstDay = Math.floor(startIdx / SLOTS_PER_DAY);
  const lastDay = Math.floor(endIdx / SLOTS_PER_DAY);
  let units = 0;
  for (let dayNumber = firstDay; dayNumber <= lastDay; dayNumber++) {
    if (isWeekendDay(dayNumber)) {
      continue;
    }
    if (offDays && offDays.has(dateOfDayNumber(dayNumber))) {
      continue;
    }
    const dayFirstUnit = dayNumber * SLOTS_PER_DAY;
    const dayLastUnit = dayFirstUnit + SLOTS_PER_DAY - 1;
    const lo = Math.max(startIdx, dayFirstUnit);
    const hi = Math.min(endIdx, dayLastUnit);
    if (hi >= lo) {
      units += hi - lo + 1;
    }
  }
  return units / SLOTS_PER_DAY;
}

/** 工作日工期（天）——直接消费存储时刻的便捷重载 */
export function spanWorkingDaysFromIso(
  startAt: string,
  endAt: string,
  offDays?: Set<string>,
): number {
  return spanWorkingDays(decodeSpanStart(startAt), decodeSpanEnd(endAt), offDays);
}
