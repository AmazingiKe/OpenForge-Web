import React, { useState, useRef, useEffect } from 'react';
import { format, parseISO, isValid } from 'date-fns';
import { Calendar, X } from 'lucide-react';
import { CalendarRangePanel } from './CalendarRangePanel';

export interface DateRange {
  start: string;
  end: string;
}

export interface DateRangeFieldProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
  label?: string;
  startLabel?: string;
  endLabel?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  error?: string;
  className?: string;
  shortcuts?: boolean;
}

export const DateRangeField: React.FC<DateRangeFieldProps> = ({
  value,
  onChange,
  label,
  startLabel = '开始日期',
  endLabel = '结束日期',
  min,
  max,
  disabled,
  error,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const startDate = value.start && isValid(parseISO(value.start)) ? parseISO(value.start) : undefined;
  const endDate = value.end && isValid(parseISO(value.end)) ? parseISO(value.end) : undefined;

  const displayText = startDate && endDate
    ? `${format(startDate, 'yyyy/MM/dd')} ~ ${format(endDate, 'yyyy/MM/dd')}`
    : startDate
      ? `${format(startDate, 'yyyy/MM/dd')} ~ ${endLabel}`
      : '';

  const minDate = min ? parseISO(min) : undefined;
  const maxDate = max ? parseISO(max) : undefined;

  const handleSelect = (start: Date, end: Date) => {
    onChange({
      start: format(start, 'yyyy-MM-dd'),
      end: format(end, 'yyyy-MM-dd'),
    });
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange({ start: '', end: '' });
  };

  // 点击外部关闭
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && (
        <label className="block text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-1.5">
          {label}
        </label>
      )}

      <div className="relative">
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          onClick={() => !disabled && setIsOpen(!isOpen)}
          onKeyDown={(e) => {
            if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              setIsOpen(!isOpen);
            }
          }}
          className={`
            w-full bg-gray-50 dark:bg-gray-800 border rounded-xl px-4 py-2.5 text-sm text-left flex items-center gap-2 transition-all cursor-pointer
            ${error
              ? 'border-red-500 ring-1 ring-red-500/20'
              : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
            }
            ${disabled ? 'opacity-50 cursor-not-allowed bg-gray-100 dark:bg-gray-900' : 'cursor-pointer'}
          `}
        >
          <span className="text-gray-400 dark:text-gray-500 shrink-0">
            <Calendar size={14} />
          </span>
          <span className={`truncate flex-1 ${!displayText ? 'text-gray-400 dark:text-gray-600' : 'text-gray-900 dark:text-white'}`}>
            {displayText || `${startLabel} ~ ${endLabel}`}
          </span>
          {displayText && !disabled && (
            <button
              onClick={handleClear}
              className="p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full text-gray-400 transition-colors"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {isOpen && !disabled && (
          <div className="absolute z-[100] mt-2 left-0 shadow-2xl animate-in fade-in zoom-in duration-200 origin-top-left">
            <CalendarRangePanel
              startDate={startDate}
              endDate={endDate}
              onSelect={handleSelect}
              minDate={minDate}
              maxDate={maxDate}
            />
          </div>
        )}
      </div>

      {error && (
        <p className="mt-1 text-xs text-red-500 font-medium">{error}</p>
      )}
    </div>
  );
};
