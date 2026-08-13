import React, { useState, useRef, useEffect } from 'react';
import { Clock, X } from 'lucide-react';
import { TimePickerPanel } from './TimePickerPanel';

export interface TimePickerProps {
  value: string; // HH:mm 或 HH:mm:ss
  onChange: (value: string) => void;
  label?: string;
  timeStep?: number;
  showSeconds?: boolean;
  min?: string;
  max?: string;
  disabled?: boolean;
  error?: string;
  className?: string;
  placeholder?: string;
  icon?: React.ReactNode;
}

export const TimePicker: React.FC<TimePickerProps> = ({
  value,
  onChange,
  label,
  timeStep = 15,
  showSeconds = false,
  min,
  max,
  disabled,
  error,
  className = '',
  placeholder = '请选择时间',
  icon = <Clock size={14} />,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const displayText = value || '';

  const handleSelect = (time: string) => {
    onChange(time);
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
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
          onClick={() => !disabled && setIsOpen(!isOpen)}
          onKeyDown={(e) => !disabled && e.key === 'Enter' && setIsOpen(!isOpen)}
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
            {icon}
          </span>
          <span className={`truncate flex-1 ${!displayText ? 'text-gray-400 dark:text-gray-600' : 'text-gray-900 dark:text-white'}`}>
            {displayText || placeholder}
          </span>
          {displayText && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full text-gray-400 transition-colors"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {isOpen && !disabled && (
          <div className="absolute z-[100] mt-2 left-0 shadow-2xl animate-in fade-in zoom-in duration-200 origin-top-left">
            <TimePickerPanel
              value={value}
              onChange={handleSelect}
              timeStep={timeStep}
              showSeconds={showSeconds}
              min={min}
              max={max}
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
