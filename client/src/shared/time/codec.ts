/**
 * 时间段存储暗号编解码（唯一住所，ADR-0014）
 * 职责：时间单元 (date, slot) ↔ 存储 ISO 时刻的唯一桥；全项目只有此处认识暗号
 * 场景：所有时间段写入走 encode，所有从 startAt/endAt 还原半天走 decode
 * 可替换性：暗号表变更（如 4 槽扩表）只改此处；解码为纯字符串操作，禁止经过本地时区
 */
import type { HalfDay, HalfDayPoint, Slot } from './types';
import { halfDayToSlot, slotToHalfDay } from './slots';

/** 标准暗号表（唯一合法时刻，UTC）：起 = 槽位起点，止 = 槽位终点（闭区间含尾） */
const START_CODES: readonly string[] = ['T00:00:00.000Z', 'T12:00:00.000Z'];
const END_CODES: readonly string[] = ['T11:59:59.999Z', 'T23:59:59.999Z'];

export function encodeSpanStart(date: string, slot: Slot): string {
  return `${date}${START_CODES[slot]}`;
}

export function encodeSpanEnd(date: string, slot: Slot): string {
  return `${date}${END_CODES[slot]}`;
}

/** 从 ISO 串提取 UTC 日期（纯切片，不经过 Date 对象） */
function isoDatePart(isoStr: string): string {
  return isoStr.slice(0, 10);
}

/** 从 ISO 串提取小时数（纯切片；无时间部分视为 0 点） */
function isoHourPart(isoStr: string): number {
  if (isoStr.length < 13 || isoStr[10] !== 'T') {
    return 0;
  }
  return Number(isoStr.slice(11, 13));
}

/** 'YYYY-MM-DD' 前一天（经 UTC 计算，无本地时区参与） */
function previousDate(date: string): string {
  const ms = Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
  const prev = new Date(ms - 24 * 60 * 60 * 1000);
  const y = prev.getUTCFullYear();
  const m = String(prev.getUTCMonth() + 1).padStart(2, '0');
  const d = String(prev.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 解码起点：时刻 → 时间单元
 * 容忍历史编码：标准暗号（A）按表解；本地无 Z（B）按字面小时解——
 * 起点语义两套编码一致：小时 ∈ [0,12) = 上半天，[12,24) = 下半天
 */
export function decodeSpanStart(isoStr: string): HalfDayPoint {
  const hour = isoHourPart(isoStr);
  let slot: Slot;
  if (hour < 12) {
    slot = 0;
  } else {
    slot = 1;
  }
  return { date: isoDatePart(isoStr), slot };
}

/**
 * 解码止点：时刻 → 时间单元（闭区间：返回「最后一个被包含的单元」）
 * 容忍历史编码的小时规则：
 * - 11:xx（A 的 AM 止）→ 当日上半天
 * - 23:xx（A 的 PM 止）→ 当日下半天
 * - 12:xx（B 的正午排他边界）→ 当日上半天（含到中午 = 上午被包含）
 * - 00:xx（B/holidayTrim 的午夜排他边界）→ 前一日下半天（午夜不含当日任何内容，
 *   不发明工时；历史「止于 00:00 视为含当天」的 D 容忍随清洗脚本归一后废除）
 */
export function decodeSpanEnd(isoStr: string): HalfDayPoint {
  const hour = isoHourPart(isoStr);
  const date = isoDatePart(isoStr);
  if (hour >= 12 && hour < 23) {
    return { date, slot: 0 };
  }
  if (hour >= 23) {
    return { date, slot: 1 };
  }
  if (hour >= 1) {
    return { date, slot: 0 };
  }
  return { date: previousDate(date), slot: 1 };
}

/** 起点半天推断（替代旧 inferHalfDay：纯字符串解码，根除本地时区错位） */
export function inferStartHalfDay(isoStr: string): HalfDay {
  if (!isoStr) {
    return 'AM';
  }
  return slotToHalfDay(decodeSpanStart(isoStr).slot);
}

/** 止点半天推断（旧 inferHalfDay 对止点的推断在东八区是反的，必须分开成对提供） */
export function inferEndHalfDay(isoStr: string): HalfDay {
  if (!isoStr) {
    return 'PM';
  }
  return slotToHalfDay(decodeSpanEnd(isoStr).slot);
}

/** 表单层便捷封装：日期 + 半天别名 → 存储时刻（替代旧 getHalfDayTime 拼接） */
export function encodeStartFromHalfDay(date: string, halfDay: HalfDay): string {
  return encodeSpanStart(date, halfDayToSlot(halfDay));
}

export function encodeEndFromHalfDay(date: string, halfDay: HalfDay): string {
  return encodeSpanEnd(date, halfDayToSlot(halfDay));
}
