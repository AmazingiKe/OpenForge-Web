/**
 * 时间段减去节假日（唯一实现）
 * 职责: 把闭区间时间段按整天休息日求差，输出剩余工作段集合（标准暗号编码，ADR-0014）
 * 场景: 时间线右键「裁剪节假日」；（阶段二）框选创建自动裁剪复用
 * 可替换性: 休息日来源由调用方注入 Set<'YYYY-MM-DD'>（法定假/公司假无感知）；
 *           算法按半天单元扫描——休息日整天裁掉该日全部槽位，半天粒度天然兼容
 */
import {
  decodeSpanStart,
  decodeSpanEnd,
  encodeSpanStart,
  encodeSpanEnd,
  pointFromUnitIndex,
  unitIndex,
} from '@/shared/time';

/** 裁剪输出的一个工作段（标准暗号 ISO） */
export interface HolidayTrimSegment {
  startAt: string;
  endAt: string;
}

/** 单元闭区间 [startIdx, endIdx] → 标准暗号段 */
function segmentFromUnits(startIdx: number, endIdx: number): HolidayTrimSegment {
  const startPoint = pointFromUnitIndex(startIdx);
  const endPoint = pointFromUnitIndex(endIdx);
  return {
    startAt: encodeSpanStart(startPoint.date, startPoint.slot),
    endAt: encodeSpanEnd(endPoint.date, endPoint.slot),
  };
}

/**
 * 区间减去休息日：逐单元扫描，落在休息日的单元裁掉，连续保留单元聚合成段
 * 不变量: 输出段单元并集 = 输入区间单元 − 休息日全天单元；全裁返回 []；无交集返回原区间一段
 */
export const subtractHolidays = (
  startAt: string,
  endAt: string,
  offDays: Set<string>,
): HolidayTrimSegment[] => {
  const startIdx = unitIndex(decodeSpanStart(startAt));
  const endIdx = unitIndex(decodeSpanEnd(endAt));
  if (endIdx < startIdx) {
    return [];
  }

  const segments: HolidayTrimSegment[] = [];
  let keptStart: number | null = null;
  for (let idx = startIdx; idx <= endIdx; idx++) {
    const isOff = offDays.has(pointFromUnitIndex(idx).date);
    if (isOff) {
      if (keptStart !== null) {
        segments.push(segmentFromUnits(keptStart, idx - 1));
        keptStart = null;
      }
    } else {
      if (keptStart === null) {
        keptStart = idx;
      }
    }
  }
  if (keptStart !== null) {
    segments.push(segmentFromUnits(keptStart, endIdx));
  }
  return segments;
};

/** 整段都落在休息日内（裁剪后什么都不剩） */
export const isFullyTrimmed = (segments: HolidayTrimSegment[]): boolean => {
  return segments.length === 0;
};

/** 裁剪结果与原区间完全一致（与休息日无交集，无需任何写入）——按单元比较，编码差异无感 */
export const isUnchanged = (
  segments: HolidayTrimSegment[],
  startAt: string,
  endAt: string,
): boolean => {
  if (segments.length !== 1) {
    return false;
  }
  const single = segments[0];
  const sameStart = unitIndex(decodeSpanStart(single.startAt)) === unitIndex(decodeSpanStart(startAt));
  const sameEnd = unitIndex(decodeSpanEnd(single.endAt)) === unitIndex(decodeSpanEnd(endAt));
  return sameStart && sameEnd;
};
