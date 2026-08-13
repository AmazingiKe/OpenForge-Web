/**
 * 周选择日历弹窗
 */
import React from 'react';
import { format, addDays, addMonths, isSameMonth, isSameDay } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { TODAY } from '@/shared/constants';
import { startOfWeek } from './utils';

interface StatusDatePickerProps {
  isOpen: boolean;
  pickerDate: Date;
  onPickerDateChange: (d: Date) => void;
  currentWeekStart: Date;
  onWeekSelect: (d: Date) => void;
  onClose: () => void;
  calendarDays: Date[];
}

export function StatusDatePicker({
  isOpen,
  pickerDate,
  onPickerDateChange,
  currentWeekStart,
  onWeekSelect,
  calendarDays,
}: StatusDatePickerProps) {
  if (!isOpen) return null;

  return (
    <div className="absolute top-full right-0 mt-2 bg-surface-elevated rounded-xl shadow-xl border border-surface-border p-4 z-50 w-64 animate-in fade-in zoom-in-95 origin-top-right">
      <div className="flex justify-between items-center mb-4">
        <button
          onClick={() => onPickerDateChange(addMonths(pickerDate, -1))}
          className="p-1 hover:bg-surface-base rounded text-text-secondary"
        >
          <ChevronLeft size={16} />
        </button>
        <span className="font-bold text-text-base text-sm">
          {format(pickerDate, 'yyyy年 M月')}
        </span>
        <button
          onClick={() => onPickerDateChange(addMonths(pickerDate, 1))}
          className="p-1 hover:bg-surface-base rounded text-text-secondary"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      <div className="grid grid-cols-7 text-center mb-2">
        {['一', '二', '三', '四', '五', '六', '日'].map((d) => (
          <span key={d} className="text-[10px] text-text-muted">
            {d}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {calendarDays.map((day, i) => {
          const isSelectedWeek =
            day >= currentWeekStart && day < addDays(currentWeekStart, 7);
          const isCurrentMonth = isSameMonth(day, pickerDate);
          const isToday = isSameDay(day, TODAY);

          return (
            <button
              key={i}
              onClick={() => {
                onWeekSelect(startOfWeek(day, { weekStartsOn: 1 }));
              }}
              className={`
                h-7 w-7 rounded-full text-xs flex items-center justify-center transition-all relative
                ${isSelectedWeek ? 'bg-blue-600 text-white font-bold' : ''}
                ${
                  !isSelectedWeek && isCurrentMonth
                    ? 'text-text-secondary hover:bg-surface-base'
                    : ''
                }
                ${
                  !isSelectedWeek && !isCurrentMonth
                    ? 'text-text-muted'
                    : ''
                }
                ${isToday && !isSelectedWeek ? 'font-bold text-blue-600' : ''}
              `}
            >
              {format(day, 'd')}
              {isToday && !isSelectedWeek && (
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-blue-600 rounded-full"></span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-3 pt-3 border-t border-surface-border text-center">
        <button
          onClick={() => {
            onWeekSelect(startOfWeek(TODAY, { weekStartsOn: 1 }));
          }}
          className="text-xs text-blue-600 dark:text-blue-400 font-bold hover:underline"
        >
          回到本周
        </button>
      </div>
    </div>
  );
}
