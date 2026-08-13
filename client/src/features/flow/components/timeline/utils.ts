/**
 * Timeline 工具函数
 * 职责：提供纯函数工具，无副作用
 * 场景：供 useTimeline Hook 和组件调用
 * 可替换性：纯函数，可单独测试
 */

import { SLOTS_PER_DAY, decodeSpanStart, spanDaysFromIso, unitIndex } from '@/shared/time';
import type { Task } from './types';
import { ROW_PADDING, TASK_GAP } from './constants';

/** 紧凑模式行高（行总高 36 内居中 12px 细条） */
const COMPACT_ROW_HEIGHT = 36;
const COMPACT_BAR_HEIGHT = 12;

/**
 * 计算 bar 在行内的垂直定位（唯一公式）
 * 职责：task bar 与段间连接线必须共用同一 top/height，公式只住这里
 */
export const computeBarVertical = (
  isCompactMode: boolean,
  currentTaskHeight: number,
  laneIndex: number,
): { top: number; height: number } => {
  if (isCompactMode) {
    return {
      top: (COMPACT_ROW_HEIGHT - COMPACT_BAR_HEIGHT) / 2,
      height: COMPACT_BAR_HEIGHT,
    };
  }
  return {
    top: ROW_PADDING + laneIndex * (currentTaskHeight + TASK_GAP),
    height: currentTaskHeight,
  };
};

/** 获取日期的零点时间 */
export const startOfDay = (d: Date): Date => {
  const newDate = new Date(d);
  newDate.setHours(0, 0, 0, 0);
  return newDate;
};

/** 判断是否为周末 */
export const isWeekend = (date: Date): boolean => {
  const day = date.getDay();
  return day === 0 || day === 6;
};

/** 格式化日期为本地 ISO 字符串，始终包含时间部分 */
export const formatLocalISO = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${h}:${m}:00`;
};

/** 计算两个日期的天数差（浮点数）——仅供交互态像素几何（拖拽 draft）使用 */
export const diffInDaysRaw = (dateA: Date, dateB: Date): number => {
  const diffMs = dateA.getTime() - dateB.getTime();
  return diffMs / (1000 * 60 * 60 * 24);
};

/** 本地 Date → 'YYYY-MM-DD'（时间轴网格按本地日历日铺列） */
const localDateKey = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/**
 * bar 起点相对时间轴起点的天偏移（唯一公式，ADR-0014）
 * 槽位制解码：上半天落整列、下半天落半列；根除 UTC 暗号经本地解析导致的 1/3 列漂移
 */
export const getTaskStartOffsetDays = (startDate: string, timelineStart: Date): number => {
  const startPoint = decodeSpanStart(startDate);
  const gridOrigin = { date: localDateKey(timelineStart), slot: 0 as const };
  return (unitIndex(startPoint) - unitIndex(gridOrigin)) / SLOTS_PER_DAY;
};

/** 获取任务持续时长（天）：槽位制单元计数 × 0.5（无止点视为起始日整天；0.5 为渲染保底） */
export const getTaskDuration = (task: Task): number => {
  if (!task.startDate) return 1;
  if (!task.endDate) return 1;
  return Math.max(0.5, spanDaysFromIso(task.startDate, task.endDate));
};
