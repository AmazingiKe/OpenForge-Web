import { HolidayDay, HolidayDayType } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// =========================================================================
// Mappers
// =========================================================================

function mapHolidayDayFromApi(data: any): HolidayDay {
  return {
    id: data.id,
    date: data.date,
    name: data.name,
    dayType: data.day_type,
    holidayType: data.holiday_type,
    year: data.year,
    note: data.note,
    isActive: data.is_active,
  };
}

// =========================================================================
// 模块级按年缓存
// 日历数据年内不变，整年取一次跨组件共享；缓存 Promise 以合并并发请求，
// 失败时移除缓存保证可重试
// =========================================================================

const yearCache = new Map<number, Promise<HolidayDay[]>>();

/** 算作「休息日」的日类型（补班日是工作日，不算） */
const OFF_DAY_TYPES: HolidayDayType[] = ['PUBLIC_HOLIDAY', 'ADJUSTED_OFF'];

/** Date → 'YYYY-MM-DD'（本地时区） */
function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 构建日期区间内的「休息日」集合（标准工作日历规则，唯一定义）
 * 休息日 = 周末 + 法定假/连休 − 调休补班的周末
 * 纯函数：假日行由调用方注入，方便单测与（阶段二）成本计算复用
 */
export function buildRestDaySet(
  startDate: string,
  endDate: string,
  holidayDays: HolidayDay[],
): Set<string> {
  const statutoryOff = new Set<string>();
  const makeupWorkdays = new Set<string>();
  for (const day of holidayDays) {
    if (OFF_DAY_TYPES.includes(day.dayType)) {
      statutoryOff.add(day.date);
    }
    if (day.dayType === 'MAKEUP_WORKDAY') {
      makeupWorkdays.add(day.date);
    }
  }

  const restDays = new Set<string>();
  const cursor = new Date(
    Number(startDate.slice(0, 4)),
    Number(startDate.slice(5, 7)) - 1,
    Number(startDate.slice(8, 10)),
  );
  let dateKey = formatDateKey(cursor);
  while (dateKey <= endDate) {
    const weekday = cursor.getDay();
    const isWeekendDay = weekday === 0 || weekday === 6;
    if (statutoryOff.has(dateKey)) {
      restDays.add(dateKey);
    } else if (isWeekendDay && !makeupWorkdays.has(dateKey)) {
      restDays.add(dateKey);
    }
    cursor.setDate(cursor.getDate() + 1);
    dateKey = formatDateKey(cursor);
  }
  return restDays;
}

function fetchYear(year: number): Promise<HolidayDay[]> {
  const cached = yearCache.get(year);
  if (cached) {
    return cached;
  }
  const request = fetchJson<any[]>(
    `${BASE_API}/calendar/holidays?start=${year}-01-01&end=${year}-12-31`,
  ).then((response) => response.map(mapHolidayDayFromApi));
  request.catch(() => {
    yearCache.delete(year);
  });
  yearCache.set(year, request);
  return request;
}

// =========================================================================
// API 对象
// =========================================================================

export const holidaysApi = {
  /**
   * 查询日期区间内的节假日日历行（闭区间，不走缓存）
   * @param start - 'YYYY-MM-DD'
   * @param end - 'YYYY-MM-DD'
   */
  listRange: async (start: string, end: string): Promise<HolidayDay[]> => {
    const response = await fetchJson<any[]>(
      `${BASE_API}/calendar/holidays?start=${start}&end=${end}`,
    );
    return response.map(mapHolidayDayFromApi);
  },

  /**
   * 取日期区间内的「休息日」集合（周末 + 法定假/连休 − 调休补班的周末）
   * 按年整取假日数据并缓存；失败抛错由调用方提示
   * @returns Set<'YYYY-MM-DD'>
   */
  getRestDaySet: async (startDate: string, endDate: string): Promise<Set<string>> => {
    const startYear = Number(startDate.slice(0, 4));
    const endYear = Number(endDate.slice(0, 4));
    const yearRequests: Promise<HolidayDay[]>[] = [];
    for (let year = startYear; year <= endYear; year++) {
      yearRequests.push(fetchYear(year));
    }
    const yearResults = await Promise.all(yearRequests);
    const holidayDays: HolidayDay[] = [];
    for (const days of yearResults) {
      holidayDays.push(...days);
    }
    return buildRestDaySet(startDate, endDate, holidayDays);
  },
};
