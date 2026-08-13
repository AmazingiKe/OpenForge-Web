import React, { useState, useEffect } from 'react';
import {
  format,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  isSameDay,
  addDays,
  eachDayOfInterval,
  parseISO,
  isBefore,
  isAfter,
  startOfDay,
  isWithinInterval,
  isSameMonth
} from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface CalendarRangePanelProps {
  startDate?: Date;
  endDate?: Date;
  onSelect: (start: Date, end: Date) => void;
  minDate?: Date;
  maxDate?: Date;
  className?: string;
  withHalfDay?: boolean;
  startHalfDay?: 'AM' | 'PM';
  endHalfDay?: 'AM' | 'PM';
  onHalfDaySelect?: (type: 'start' | 'end', value: 'AM' | 'PM') => void;
  /**
   * 布局模式
   * - auto: 根据视口宽度自动切换（<768px 单日历，≥768px 双日历）
   * - single: 强制单日历
   * - dual: 强制双日历
   */
  layout?: 'auto' | 'single' | 'dual';
}

/** 单/双日历切换的视口阈值（与 Tailwind md 一致） */
const DUAL_LAYOUT_MIN_WIDTH = 768;

export const CalendarRangePanel: React.FC<CalendarRangePanelProps> = ({
  startDate,
  endDate,
  onSelect,
  minDate,
  maxDate,
  className = '',
  withHalfDay = false,
  startHalfDay = 'AM',
  endHalfDay = 'PM',
  onHalfDaySelect,
  layout = 'auto',
}) => {
  const [leftMonth, setLeftMonth] = useState(startDate || new Date());

  // 视口宽度监听：auto 模式下决定单/双日历
  const [isNarrow, setIsNarrow] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < DUAL_LAYOUT_MIN_WIDTH;
  });
  useEffect(() => {
    if (layout !== 'auto') return;
    const mq = window.matchMedia(`(max-width: ${DUAL_LAYOUT_MIN_WIDTH - 1}px)`);
    const handler = (e: MediaQueryListEvent) => setIsNarrow(e.matches);
    setIsNarrow(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [layout]);

  // 是否使用双日历
  let useDual: boolean;
  if (layout === 'dual') {
    useDual = true;
  } else if (layout === 'single') {
    useDual = false;
  } else {
    useDual = !isNarrow;
  }
  const [tempStart, setTempStart] = useState<Date | undefined>(startDate);
  const [tempEnd, setTempEnd] = useState<Date | undefined>(endDate);

  // 右侧日历始终显示左侧的下一个月
  const rightMonth = addMonths(leftMonth, 1);

  const nextMonth = () => setLeftMonth(addMonths(leftMonth, 1));
  const prevMonth = () => setLeftMonth(subMonths(leftMonth, 1));

  // 生成日历天数的函数
  const generateCalendarDays = (month: Date) => {
    const monthStart = startOfMonth(month);
    const monthEnd = endOfMonth(monthStart);
    const startDateOfCalendar = startOfWeek(monthStart);
    const endDateOfCalendar = endOfWeek(monthEnd);

    return eachDayOfInterval({
      start: startDateOfCalendar,
      end: endDateOfCalendar,
    });
  };

  const leftCalendarDays = generateCalendarDays(leftMonth);
  const rightCalendarDays = generateCalendarDays(rightMonth);

  const weekDays = ['日', '一', '二', '三', '四', '五', '六'];

  const isDateDisabled = (date: Date) => {
    const day = startOfDay(date);
    if (minDate && isBefore(day, startOfDay(minDate))) return true;
    if (maxDate && isAfter(day, startOfDay(maxDate))) return true;
    return false;
  };

  const handleDateClick = (date: Date) => {
    if (isDateDisabled(date)) return;

    if (!tempStart || (tempStart && tempEnd)) {
      // 开始新的选择
      setTempStart(date);
      setTempEnd(undefined);
    } else {
      // 选择结束日期
      if (isBefore(date, tempStart)) {
        // 如果选择的日期早于开始日期，交换
        setTempEnd(tempStart);
        setTempStart(date);
      } else {
        setTempEnd(date);
      }
    }
  };

  const isInRange = (date: Date) => {
    if (!tempStart || !tempEnd) return false;
    return isWithinInterval(date, { start: tempStart, end: tempEnd });
  };

  const isRangeStart = (date: Date) => {
    return tempStart && isSameDay(date, tempStart);
  };

  const isRangeEnd = (date: Date) => {
    return tempEnd && isSameDay(date, tempEnd);
  };

  const handleClear = () => {
    setTempStart(undefined);
    setTempEnd(undefined);
  };

  const handleConfirm = () => {
    if (tempStart && tempEnd) {
      onSelect(tempStart, tempEnd);
    }
  };

  // 渲染单个日历
  const renderCalendar = (month: Date, calendarDays: Date[]) => (
    <div className="flex-1 min-w-[200px]">
      {/* Month Header */}
      <div className="text-center mb-1.5">
        <span className="text-sm font-bold text-gray-900 dark:text-white">
          {format(month, 'yyyy年 M月', { locale: zhCN })}
        </span>
      </div>

      {/* Week Header */}
      <div className="grid grid-cols-7 mb-1">
        {weekDays.map((day) => (
          <div key={day} className="text-center text-xs font-bold text-gray-400 uppercase tracking-wider py-0.5">
            {day}
          </div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-0.5">
        {calendarDays.map((day, idx) => {
          const isDisabled = isDateDisabled(day);
          const isStart = isRangeStart(day);
          const isEnd = isRangeEnd(day);
          const inRange = isInRange(day);
          const isCurrentMonth = isSameMonth(day, month);
          const isToday = isSameDay(day, new Date());

          return (
            <button
              key={idx}
              onClick={() => !isDisabled && handleDateClick(day)}
              disabled={isDisabled}
              className={`
                h-7 w-7 text-xs rounded-md flex items-center justify-center transition-all relative font-medium
                ${!isCurrentMonth ? 'text-gray-300 dark:text-gray-600' : 'text-gray-700 dark:text-gray-200'}
                ${isStart || isEnd
                  ? 'bg-blue-500 text-white font-bold shadow-sm z-10'
                  : inRange
                    ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
                    : isDisabled
                      ? 'cursor-not-allowed opacity-30'
                      : 'hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer'
                }
                ${isToday && !isStart && !isEnd ? 'border-2 border-blue-500' : ''}
              `}
            >
              {format(day, 'd')}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className={`px-3 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl ${className}`}>
      {/* Navigation Header */}
      <div className="flex items-center justify-between mb-2">
        <button
          onClick={prevMonth}
          className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors text-gray-500 dark:text-gray-400"
        >
          <ChevronLeft size={16} />
        </button>
        <div className="text-xs text-gray-500 dark:text-gray-400 font-medium">
          {!tempStart ? '请选择开始日期' : !tempEnd ? '请选择结束日期' : '已选择范围'}
        </div>
        <button
          onClick={nextMonth}
          className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors text-gray-500 dark:text-gray-400"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* 日历主体：单 / 双 */}
      {useDual ? (
        <div className="flex gap-4">
          {renderCalendar(leftMonth, leftCalendarDays)}
          <div className="w-px bg-gray-200 dark:bg-gray-700"></div>
          {renderCalendar(rightMonth, rightCalendarDays)}
        </div>
      ) : (
        renderCalendar(leftMonth, leftCalendarDays)
      )}

      {/* Half Day Selection (Stacked UI) */}
      {withHalfDay && (
        <div className="mt-2">
          <div className="grid grid-cols-2 gap-3">
            {/* Start Time Half Day */}
            <div>
              <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-0.5">开始时间</label>
              <div className="flex gap-1">
                <button
                  onClick={() => onHalfDaySelect?.('start', 'AM')}
                  className={`flex-1 py-0.5 px-2 text-xs rounded-md transition-all font-bold ${startHalfDay === 'AM'
                      ? 'bg-blue-500 text-white shadow-sm'
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600'
                    }`}
                >
                  上午
                </button>
                <button
                  onClick={() => onHalfDaySelect?.('start', 'PM')}
                  className={`flex-1 py-0.5 px-2 text-xs rounded-md transition-all font-bold ${startHalfDay === 'PM'
                      ? 'bg-blue-500 text-white shadow-sm'
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600'
                    }`}
                >
                  下午
                </button>
              </div>
            </div>

            {/* End Time Half Day */}
            <div>
              <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-0.5">结束时间</label>
              <div className="flex gap-1">
                <button
                  onClick={() => onHalfDaySelect?.('end', 'AM')}
                  className={`flex-1 py-0.5 px-2 text-xs rounded-md transition-all font-bold ${endHalfDay === 'AM'
                      ? 'bg-blue-500 text-white shadow-sm'
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600'
                    }`}
                >
                  上午
                </button>
                <button
                  onClick={() => onHalfDaySelect?.('end', 'PM')}
                  className={`flex-1 py-0.5 px-2 text-xs rounded-md transition-all font-bold ${endHalfDay === 'PM'
                      ? 'bg-blue-500 text-white shadow-sm'
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600'
                    }`}
                >
                  下午
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="mt-3 pt-2 border-t border-gray-100 dark:border-gray-700 flex justify-between items-center">
        <button
          onClick={handleClear}
          className="text-xs text-gray-500 hover:text-gray-600 font-medium py-1 px-3 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
        >
          清除
        </button>
        <div className="flex gap-2">
          <button
            onClick={() => {
              const today = new Date();
              setTempStart(today);
              setTempEnd(today);
            }}
            className="text-xs text-gray-500 hover:text-gray-600 font-medium py-1 px-3 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
          >
            今天
          </button>
          <button
            onClick={handleConfirm}
            disabled={!tempStart || !tempEnd}
            className={`text-xs font-bold py-1 px-4 rounded-md transition-colors ${tempStart && tempEnd
                ? 'bg-blue-500 text-white hover:bg-blue-600 shadow-sm'
                : 'bg-gray-100 dark:bg-gray-700 text-gray-400 cursor-not-allowed'
              }`}
          >
            确定
          </button>
        </div>
      </div>
    </div>
  );
};

