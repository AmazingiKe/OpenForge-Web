import React from 'react';
import { format, parseISO, isValid } from 'date-fns';
import { ArrowRight } from 'lucide-react';
import { DateField } from './DateField';
import { TimePicker } from './TimePicker';

export interface DateTimeRange {
  start: string; // ISO 8601
  end: string;   // ISO 8601
}

export interface DateTimeRangeFieldProps {
  value: DateTimeRange;
  onChange: (range: DateTimeRange) => void;
  label?: string;
  startLabel?: string;
  endLabel?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  error?: string;
  className?: string;
  timeStep?: number;
}

export const DateTimeRangeField: React.FC<DateTimeRangeFieldProps> = ({
  value,
  onChange,
  label,
  startLabel = '开始时间',
  endLabel = '结束时间',
  min,
  max,
  disabled,
  error,
  className = '',
  timeStep = 15,
}) => {
  const splitDateTime = (dateTime: string) => {
    const dt = parseISO(dateTime);
    if (!isValid(dt)) return { date: '', time: '' };
    return {
      date: format(dt, 'yyyy-MM-dd'),
      time: format(dt, 'HH:mm'),
    };
  };

  const handleStartChange = (date: string, time: string) => {
    const newStart = `${date}T${time || '00:00'}`;
    let newEnd = value.end;
    if (newStart && value.end && newStart > value.end) {
      newEnd = newStart;
    }
    onChange({ start: newStart, end: newEnd });
  };

  const handleEndChange = (date: string, time: string) => {
    const newEnd = `${date}T${time || '00:00'}`;
    let newStart = value.start;
    if (newEnd && value.start && value.start > newEnd) {
      newStart = newEnd;
    }
    onChange({ start: newStart, end: newEnd });
  };

  const start = splitDateTime(value.start);
  const end = splitDateTime(value.end);

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label className="block text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
          {label}
        </label>
      )}

      <div className="flex flex-col gap-2">
        {/* Start Group */}
        <div className="flex items-center gap-2">
          <DateField
            value={start.date}
            onChange={(date) => handleStartChange(date, start.time)}
            placeholder={startLabel}
            min={min ? splitDateTime(min).date : undefined}
            max={max ? splitDateTime(max).date : undefined}
            disabled={disabled}
            className="flex-1"
          />
          <TimePicker
            value={start.time}
            onChange={(time) => handleStartChange(start.date, time)}
            timeStep={timeStep}
            disabled={disabled}
            className="w-32"
          />
        </div>

        <div className="flex justify-center text-gray-300 dark:text-gray-600">
           <ArrowRight size={14} />
        </div>

        {/* End Group */}
        <div className="flex items-center gap-2">
          <DateField
            value={end.date}
            onChange={(date) => handleEndChange(date, end.time)}
            placeholder={endLabel}
            min={start.date || (min ? splitDateTime(min).date : undefined)}
            max={max ? splitDateTime(max).date : undefined}
            disabled={disabled}
            className="flex-1"
          />
          <TimePicker
            value={end.time}
            onChange={(time) => handleEndChange(end.date, time)}
            timeStep={timeStep}
            disabled={disabled}
            className="w-32"
          />
        </div>
      </div>

      {error && (
        <p className="mt-1 text-xs text-red-500 font-medium">{error}</p>
      )}
    </div>
  );
};
