/**
 * 时间颗粒度类型（唯一住所，ADR-0014）
 * 职责：定义槽位制三层模型的类型——颗粒度常量、槽位、时间单元
 * 场景：排期时间段的编解码、工期计算、表单半天选择全部消费此处类型
 * 可替换性：颗粒度升级（如 4 槽）只改 SLOTS_PER_DAY 与 Slot 取值域，算法零改动
 */

/** 每天槽数（当前半天制 = 2；ADR-0014 锁定 1 槽恒等 0.5 天） */
export const SLOTS_PER_DAY = 2;

/** 槽位：0 = 上半天，1 = 下半天。计算层只见数字，禁止携带业务判断 */
export type Slot = 0 | 1;

/** 半天别名：表单/控件层沿用的语义标签，与 Slot 一一对应 */
export type HalfDay = 'AM' | 'PM';

/** 时间单元：排期的最小原子 (日期, 槽位)，不可再分 */
export interface HalfDayPoint {
  /** 'YYYY-MM-DD'（UTC 日期，与存储暗号的日期部分一致） */
  date: string;
  slot: Slot;
}
