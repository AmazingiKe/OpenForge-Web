/**
 * 日期工具（甘特视图专用）
 * 职责：日期 ↔ 像素 ↔ ISO 字符串相互转换
 * 场景：甘特渲染 + 拖拽 + 月份分段
 * 可替换性：纯函数，无副作用，可单测
 */

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function parseIsoDate(value: string | Date): Date {
  if (value instanceof Date) return new Date(value.getTime());
  // 仅取 YYYY-MM-DD 部分构建本地日期，避免 UTC 时区漂移
  const trimmed = value.slice(0, 10);
  const [y, m, d] = trimmed.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function diffDays(a: Date, b: Date): number {
  // 按天差，丢秒数
  const aMid = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const bMid = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.round((aMid - bMid) / MS_PER_DAY);
}

export function addDays(d: Date, days: number): Date {
  const next = new Date(d.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

// 月份段
export interface MonthSegment {
  year: number;
  month: number;     // 0-11
  label: string;
  days: number;      // 本段在视图内显示的天数
  startDay: number;  // 本段第一天对应实际日（首段可能不是 1）
}

export function buildMonthSegments(viewStart: Date, viewEnd: Date): MonthSegment[] {
  const segments: MonthSegment[] = [];
  const cursor = new Date(viewStart.getFullYear(), viewStart.getMonth(), 1);
  while (cursor <= viewEnd) {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    let daysInMonth = new Date(year, month + 1, 0).getDate();
    let startDay = 1;
    if (segments.length === 0) {
      startDay = viewStart.getDate();
      daysInMonth = daysInMonth - viewStart.getDate() + 1;
    }
    const nextMonth = new Date(year, month + 1, 1);
    if (nextMonth > viewEnd) {
      // 末段
      daysInMonth = viewEnd.getDate() - (segments.length === 0 ? viewStart.getDate() - 1 : 0);
    }
    if (daysInMonth > 0) {
      segments.push({
        year,
        month,
        label: `${year}/${month + 1}`,
        days: daysInMonth,
        startDay,
      });
    }
    cursor.setMonth(cursor.getMonth() + 1);
    if (segments.length > 24) break;
  }
  return segments;
}
