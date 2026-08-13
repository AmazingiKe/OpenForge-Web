/**
 * 时间颗粒度系统统一出口（ADR-0014）
 * 职责：槽位制三层模型（颗粒度/单元/段）的唯一对外门面
 * 场景：业务代码一律 import '@/shared/time'，禁止绕过此模块手拼/手解时刻
 * 可替换性：内部文件结构调整不影响消费方
 */
export { SLOTS_PER_DAY } from './types';
export type { Slot, HalfDay, HalfDayPoint } from './types';

export { SLOT_DEFS, halfDayToSlot, slotToHalfDay, slotLabel } from './slots';
export type { SlotDef } from './slots';

export {
  encodeSpanStart,
  encodeSpanEnd,
  encodeStartFromHalfDay,
  encodeEndFromHalfDay,
  decodeSpanStart,
  decodeSpanEnd,
  inferStartHalfDay,
  inferEndHalfDay,
} from './codec';

export {
  unitIndex,
  pointFromUnitIndex,
  shiftHalfDayPoint,
  spanUnits,
  spanDays,
  spanDaysFromIso,
  spanWorkingDays,
  spanWorkingDaysFromIso,
} from './duration';
