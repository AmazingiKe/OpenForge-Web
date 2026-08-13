import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { format, parseISO, isValid } from 'date-fns';
import { Calendar as CalendarIcon, X } from 'lucide-react';
import { CalendarPanel } from './CalendarPanel';

export interface DateFieldProps {
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  label?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  error?: string;
  className?: string;
  placeholder?: string;
  icon?: React.ReactNode;
}

export const DateField: React.FC<DateFieldProps> = ({
  value,
  onChange,
  label,
  min,
  max,
  disabled,
  error,
  className = '',
  placeholder = '请选择日期',
  icon = <CalendarIcon size={14} />,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const selectedDate = value && isValid(parseISO(value)) ? parseISO(value) : undefined;
  const displayText = selectedDate ? format(selectedDate, 'yyyy/MM/dd') : '';

  const minDate = min ? parseISO(min) : undefined;
  const maxDate = max ? parseISO(max) : undefined;

  const updatePosition = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const popoverHeight = 320;

    let top = rect.bottom + window.scrollY + 8;
    if (spaceBelow < popoverHeight && rect.top > popoverHeight) {
      top = rect.top + window.scrollY - popoverHeight - 8;
    }

    setPopoverStyle({
      position: 'absolute',
      top,
      left: rect.left + window.scrollX,
      zIndex: 9999,
    });
  };

  useEffect(() => {
    if (isOpen) updatePosition();
  }, [isOpen]);

  const handleSelect = (date: Date) => {
    onChange(format(date, 'yyyy-MM-dd'));
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
  };

  // 点击外部关闭
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current && !containerRef.current.contains(target) &&
        popoverRef.current && !popoverRef.current.contains(target)
      ) {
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
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen(!isOpen)}
          className={`
            w-full bg-gray-50 dark:bg-gray-800 border rounded-xl px-4 py-2.5 text-sm text-left flex items-center gap-2 transition-all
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
        </button>

        {displayText && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full text-gray-400 transition-colors z-10"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {error && (
        <p className="mt-1 text-xs text-red-500 font-medium">{error}</p>
      )}

      {/* 日历弹窗 - Portal 挂到 body，避免被父级 overflow 裁切 */}
      {isOpen && !disabled && createPortal(
        <div
          ref={popoverRef}
          style={popoverStyle}
          className="fixed animate-in fade-in zoom-in duration-200 origin-top-left shadow-2xl"
        >
          <CalendarPanel
            selectedDate={selectedDate}
            onSelect={handleSelect}
            minDate={minDate}
            maxDate={maxDate}
          />
        </div>,
        document.body
      )}
    </div>
  );
};
