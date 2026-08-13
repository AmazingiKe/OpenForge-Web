/**
 * 槽位语义翻译表（唯一住所，ADR-0014）
 * 职责：槽位数字 ↔ 显示语义（标签/钟点）的唯一映射；钟点仅供显示，不进存储不进算法
 * 场景：表单半天选择器、排期摘要、报表展示取文案一律 import 此表
 * 可替换性：改文案/改上班钟点只动此表，历史数据与计算零感知
 */
import type { HalfDay, Slot } from './types';

export interface SlotDef {
  slot: Slot;
  /** 表单层沿用的语义别名 */
  halfDay: HalfDay;
  /** 显示文案 */
  label: string;
  /** 真实工作钟点——仅显示用（口径 A：工期恒按 1 槽 = 0.5 天计，与钟点时长无关） */
  workHours: string;
}

export const SLOT_DEFS: readonly SlotDef[] = [
  { slot: 0, halfDay: 'AM', label: '上午', workHours: '09:00~12:00' },
  { slot: 1, halfDay: 'PM', label: '下午', workHours: '12:00~18:00' },
];

export function halfDayToSlot(halfDay: HalfDay): Slot {
  if (halfDay === 'AM') {
    return 0;
  }
  return 1;
}

export function slotToHalfDay(slot: Slot): HalfDay {
  if (slot === 0) {
    return 'AM';
  }
  return 'PM';
}

export function slotLabel(slot: Slot): string {
  return SLOT_DEFS[slot].label;
}
