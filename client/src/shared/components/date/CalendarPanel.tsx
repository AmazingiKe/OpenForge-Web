import React, { useState } from 'react';
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  isSameMonth, 
  isSameDay, 
  addDays, 
  eachDayOfInterval,
  isWithinInterval,
  parseISO,
  isBefore,
  isAfter,
  startOfDay
} from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface CalendarPanelProps {
  selectedDate?: Date;
  onSelect: (date: Date) => void;
  minDate?: Date;
  maxDate?: Date;
  className?: string;
}

export const CalendarPanel: React.FC<CalendarPanelProps> = ({
  selectedDate,
  onSelect,
  minDate,
  maxDate,
  className = '',
}) => {
  const [currentMonth, setCurrentMonth] = useState(selectedDate || new Date());

  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const prevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const startDate = startOfWeek(monthStart);
  const endDate = endOfWeek(monthEnd);

  const calendarDays = eachDayOfInterval({
    start: startDate,
    end: endDate,
  });

  const weekDays = ['日', '一', '二', '三', '四', '五', '六'];

  const isDateDisabled = (date: Date) => {
    const day = startOfDay(date);
    if (minDate && isBefore(day, startOfDay(minDate))) return true;
    if (maxDate && isAfter(day, startOfDay(maxDate))) return true;
    return false;
  };

  return (
    <div className={`p-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl w-[280px] ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={prevMonth}
          className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors text-gray-500 dark:text-gray-400"
        >
          <ChevronLeft size={18} />
        </button>
        <span className="text-sm font-bold text-gray-900 dark:text-white">
          {format(currentMonth, 'yyyy年 M月', { locale: zhCN })}
        </span>
        <button
          onClick={nextMonth}
          className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors text-gray-500 dark:text-gray-400"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Week Header */}
      <div className="grid grid-cols-7 mb-2">
        {weekDays.map((day) => (
          <div key={day} className="text-center text-[10px] font-bold text-gray-400 uppercase tracking-widest py-1">
            {day}
          </div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-1">
        {calendarDays.map((day, idx) => {
          const isDisabled = isDateDisabled(day);
          const isSelected = selectedDate && isSameDay(day, selectedDate);
          const isCurrentMonth = isSameMonth(day, monthStart);
          const isToday = isSameDay(day, new Date());

          return (
            <button
              key={idx}
              onClick={() => !isDisabled && onSelect(day)}
              disabled={isDisabled}
              className={`
                h-8 w-8 text-xs rounded-lg flex items-center justify-center transition-all
                ${!isCurrentMonth ? 'text-gray-300 dark:text-gray-600' : 'text-gray-700 dark:text-gray-200'}
                ${isSelected 
                  ? 'bg-blue-500 text-white font-bold shadow-sm' 
                  : isDisabled
                    ? 'cursor-not-allowed opacity-30'
                    : 'hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer'
                }
                ${isToday && !isSelected ? 'border border-blue-500 text-blue-500' : ''}
              `}
            >
              {format(day, 'd')}
            </button>
          );
        })}
      </div>
      
      {/* Today Shortcut */}
      <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 flex justify-center">
        <button
          onClick={() => onSelect(new Date())}
          className="text-xs text-blue-500 hover:text-blue-600 font-medium py-1 px-3 rounded-md hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
        >
          今天
        </button>
      </div>
    </div>
  );
};
