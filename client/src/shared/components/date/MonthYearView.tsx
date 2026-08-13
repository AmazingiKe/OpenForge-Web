import React from 'react';
import { format, setMonth, setYear } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface MonthYearViewProps {
  year: number;
  value?: string; // YYYY-MM
  onSelectMonth?: (year: number, month: number) => void;
  onChangeYear?: (year: number) => void;
  monthData?: Record<string, any>;
  mode?: 'select' | 'display';
  className?: string;
  disabled?: boolean;
}

export const MonthYearView: React.FC<MonthYearViewProps> = ({
  year,
  value,
  onSelectMonth,
  onChangeYear,
  monthData,
  mode = 'display',
  className = '',
  disabled = false,
}) => {
  const months = Array.from({ length: 12 }, (_, i) => i + 1);

  const handleMonthClick = (month: number) => {
    if (disabled || !onSelectMonth) return;
    onSelectMonth(year, month);
  };

  const handlePrevYear = () => {
    if (disabled || !onChangeYear) return;
    onChangeYear(year - 1);
  };

  const handleNextYear = () => {
    if (disabled || !onChangeYear) return;
    onChangeYear(year + 1);
  };

  return (
    <div className={`p-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl w-[320px] ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        {onChangeYear ? (
          <button
            onClick={handlePrevYear}
            disabled={disabled}
            className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors text-gray-500 dark:text-gray-400 disabled:opacity-30"
          >
            <ChevronLeft size={18} />
          </button>
        ) : <div className="w-8" />}

        <span className="text-sm font-bold text-gray-900 dark:text-white">
          {year}年
        </span>

        {onChangeYear ? (
          <button
            onClick={handleNextYear}
            disabled={disabled}
            className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors text-gray-500 dark:text-gray-400 disabled:opacity-30"
          >
            <ChevronRight size={18} />
          </button>
        ) : <div className="w-8" />}
      </div>

      {/* Months Grid */}
      <div className="grid grid-cols-3 gap-2">
        {months.map((month) => {
          const monthKey = `${year}-${String(month).padStart(2, '0')}`;
          const isSelected = value === monthKey;
          const data = monthData?.[monthKey];
          
          return (
            <button
              key={month}
              onClick={() => handleMonthClick(month)}
              disabled={disabled}
              className={`
                flex flex-col items-center justify-center p-3 rounded-xl border transition-all
                ${isSelected 
                  ? 'bg-blue-500 border-blue-500 text-white font-bold shadow-md' 
                  : 'bg-gray-50 dark:bg-gray-900 border-gray-100 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-700'
                }
                ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
              `}
            >
              <span className="text-sm">
                {month}月
              </span>
              {data && (
                <span className={`text-[10px] mt-1 truncate max-w-full ${isSelected ? 'text-blue-100' : 'text-gray-400'}`}>
                  {String(data)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
