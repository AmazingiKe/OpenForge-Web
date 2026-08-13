import React, { useRef, useEffect } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';

export interface TimePickerPanelProps {
  value: string; // HH:mm 或 HH:mm:ss
  onChange: (value: string) => void;
  timeStep?: number;
  showSeconds?: boolean;
  min?: string;
  max?: string;
  className?: string;
}

interface TimeColumnProps {
  items: string[];
  selected: string;
  onSelect: (value: string) => void;
  label: string;
  disabled?: (value: string) => boolean;
}

const TimeColumn: React.FC<TimeColumnProps> = ({ items, selected, onSelect, label, disabled }) => {
  const selectedRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // 自动滚动到选中项
    if (selectedRef.current) {
      selectedRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [selected]);

  return (
    <div className="flex-1 flex flex-col">
      <div className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest text-center mb-2">
        {label}
      </div>
      <div className="relative flex-1 overflow-hidden">
        {/* 渐变遮罩 */}
        <div className="absolute top-0 left-0 right-0 h-8 bg-gradient-to-b from-white dark:from-gray-800 to-transparent pointer-events-none z-10" />
        <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-white dark:from-gray-800 to-transparent pointer-events-none z-10" />

        {/* 滚动列表 */}
        <div className="h-[200px] overflow-y-auto custom-scrollbar px-1">
          <div className="py-20">
            {items.map((item) => {
              const isSelected = item === selected;
              const isDisabled = disabled?.(item) || false;

              return (
                <button
                  key={item}
                  ref={isSelected ? selectedRef : null}
                  onClick={() => !isDisabled && onSelect(item)}
                  disabled={isDisabled}
                  className={`
                    w-full py-2 px-3 text-sm rounded-lg transition-all my-0.5
                    ${isSelected
                      ? 'bg-blue-500 text-white font-bold shadow-sm'
                      : isDisabled
                        ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed'
                        : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer'
                    }
                  `}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export const TimePickerPanel: React.FC<TimePickerPanelProps> = ({
  value,
  onChange,
  timeStep = 15,
  showSeconds = false,
  min,
  max,
  className = '',
}) => {
  // 解析当前时间
  const [hours, minutes, seconds] = value.split(':');
  const currentHour = hours || '00';
  const currentMinute = minutes || '00';
  const currentSecond = seconds || '00';

  // 生成选项
  const hourOptions = Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, '0'));
  const minuteOptions = Array.from({ length: 60 / timeStep }, (_, i) => (i * timeStep).toString().padStart(2, '0'));
  const secondOptions = Array.from({ length: 60 }, (_, i) => i.toString().padStart(2, '0'));

  // 时间验证
  const isTimeDisabled = (h: string, m: string, s: string = '00') => {
    const time = showSeconds ? `${h}:${m}:${s}` : `${h}:${m}`;
    if (min && time < min) return true;
    if (max && time > max) return true;
    return false;
  };

  const handleHourChange = (h: string) => {
    const newTime = showSeconds ? `${h}:${currentMinute}:${currentSecond}` : `${h}:${currentMinute}`;
    if (!isTimeDisabled(h, currentMinute, currentSecond)) {
      onChange(newTime);
    }
  };

  const handleMinuteChange = (m: string) => {
    const newTime = showSeconds ? `${currentHour}:${m}:${currentSecond}` : `${currentHour}:${m}`;
    if (!isTimeDisabled(currentHour, m, currentSecond)) {
      onChange(newTime);
    }
  };

  const handleSecondChange = (s: string) => {
    const newTime = `${currentHour}:${currentMinute}:${s}`;
    if (!isTimeDisabled(currentHour, currentMinute, s)) {
      onChange(newTime);
    }
  };

  // 快捷时间
  const shortcuts = [
    { label: '现在', value: () => {
      const now = new Date();
      const h = now.getHours().toString().padStart(2, '0');
      const m = Math.floor(now.getMinutes() / timeStep) * timeStep;
      const mStr = m.toString().padStart(2, '0');
      return showSeconds ? `${h}:${mStr}:00` : `${h}:${mStr}`;
    }},
    { label: '09:00', value: () => showSeconds ? '09:00:00' : '09:00' },
    { label: '14:00', value: () => showSeconds ? '14:00:00' : '14:00' },
    { label: '18:00', value: () => showSeconds ? '18:00:00' : '18:00' },
  ];

  return (
    <div className={`p-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl ${className}`}>
      {/* 快捷时间 */}
      <div className="flex gap-2 mb-4 pb-3 border-b border-gray-100 dark:border-gray-700">
        {shortcuts.map((shortcut) => (
          <button
            key={shortcut.label}
            onClick={() => onChange(shortcut.value())}
            className="flex-1 px-2 py-1.5 text-xs text-blue-500 hover:text-blue-600 font-medium rounded-md hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
          >
            {shortcut.label}
          </button>
        ))}
      </div>

      {/* 时间列 */}
      <div className="flex gap-2">
        <TimeColumn
          items={hourOptions}
          selected={currentHour}
          onSelect={handleHourChange}
          label="时"
          disabled={(h) => isTimeDisabled(h, currentMinute, currentSecond)}
        />
        <TimeColumn
          items={minuteOptions}
          selected={currentMinute}
          onSelect={handleMinuteChange}
          label="分"
          disabled={(m) => isTimeDisabled(currentHour, m, currentSecond)}
        />
        {showSeconds && (
          <TimeColumn
            items={secondOptions}
            selected={currentSecond}
            onSelect={handleSecondChange}
            label="秒"
            disabled={(s) => isTimeDisabled(currentHour, currentMinute, s)}
          />
        )}
      </div>
    </div>
  );
};
