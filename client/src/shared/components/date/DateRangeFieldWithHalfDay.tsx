/**
 * DateRangeFieldWithHalfDay
 * 
 * 职责：支持半天颗粒度的日期范围选择器组件
 * 场景：用于任务时间线、工作流等需要精确到"上午/下午"的场景
 * 可替换性：可替换为普通 DateRangeField（不带半日选择）
 */

import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { format, parseISO, isValid } from 'date-fns';
import { Calendar, X } from 'lucide-react';
import { CalendarRangePanel } from './CalendarRangePanel';

// 半天类型唯一住所在 shared/time（ADR-0014），此处 re-export 保持既有 import 路径稳定
import { slotLabel, halfDayToSlot, type HalfDay } from '@/shared/time';
export type { HalfDay };

/**
 * 带半天信息的日期时间范围
 * 用于存储开始/结束日期及其对应的半天颗粒度
 */
export interface DateTimeRangeWithHalfDay {
  start: string; // YYYY-MM-DD 格式
  startHalfDay: HalfDay; // 开始时间的半天类型
  end: string; // YYYY-MM-DD 格式
  endHalfDay: HalfDay; // 结束时间的半天类型
}

/**
 * DateRangeFieldWithHalfDay 组件属性
 * 提供日期范围选择功能，支持上午/下午的精确选择
 */
export interface DateRangeFieldWithHalfDayProps {
  /** 当前选中的日期范围值 */
  value: DateTimeRangeWithHalfDay;
  /** 日期范围变化回调 */
  onChange: (range: DateTimeRangeWithHalfDay) => void;
  /** 字段标签（可选） */
  label?: string;
  /** 开始时间占位符文本 */
  startLabel?: string;
  /** 结束时间占位符文本 */
  endLabel?: string;
  /** 最小可选日期 (YYYY-MM-DD) */
  min?: string;
  /** 最大可选日期 (YYYY-MM-DD) */
  max?: string;
  /** 是否禁用 */
  disabled?: boolean;
  /** 错误提示文本 */
  error?: string;
  /** 额外 CSS 类名 */
  className?: string;
  /** 挂载时自动展开弹窗（用于内联编辑场景） */
  defaultOpen?: boolean;
  /** 日历弹窗从展开变为关闭时触发（点空白/选完/确认）；用于内联编辑收尾 */
  onClose?: () => void;
}

/**
 * 日期范围选择器（带半天颗粒度）
 * 
 * 功能特性：
 * - 支持日期范围选择（开始日期 ~ 结束日期）
 * - 支持半天精度（上午/下午）
 * - 点击外部自动关闭
 * - 支持清空操作
 * - 支持日期范围限制（min/max）
 * 
 * 使用示例：
 * ```tsx
 * <DateRangeFieldWithHalfDay
 *   value={{ start: '2024-01-01', startHalfDay: 'AM', end: '2024-01-05', endHalfDay: 'PM' }}
 *   onChange={(val) => console.log(val)}
 *   label="项目时间"
 * />
 * ```
 */
export const DateRangeFieldWithHalfDay: React.FC<DateRangeFieldWithHalfDayProps> = ({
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
  defaultOpen = false,
  onClose,
}) => {
  /** 弹窗展开状态 */
  const [isOpen, setIsOpen] = useState(defaultOpen);

  // 日历从开→关时回调一次（点空白/选完/确认均经此），供内联编辑收尾
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const prevOpenRef = useRef(isOpen);
  useEffect(() => {
    if (prevOpenRef.current && !isOpen) {
      onCloseRef.current?.();
    }
    prevOpenRef.current = isOpen;
  }, [isOpen]);
  /** 容器引用，用于检测外部点击 */
  const containerRef = useRef<HTMLDivElement>(null);
  /** 弹窗引用，用于检测外部点击 */
  const popoverRef = useRef<HTMLDivElement>(null);
  /** 弹窗位置状态 */
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  // 解析开始日期
  const startDate = value.start && isValid(parseISO(value.start)) ? parseISO(value.start) : undefined;
  // 解析结束日期
  const endDate = value.end && isValid(parseISO(value.end)) ? parseISO(value.end) : undefined;

  /**
   * 格式化半天显示文本：文案唯一住所在 shared/time 翻译表
   */
  const formatHalfDay = (halfDay: HalfDay) => {
    return slotLabel(halfDayToSlot(halfDay));
  };

  /**
   * 生成显示文本
   * 格式：yyyy/MM/dd 上午 ~ yyyy/MM/dd 下午
   */
  const displayText = startDate && endDate
    ? `${format(startDate, 'yyyy/MM/dd')} ${formatHalfDay(value.startHalfDay)} ~ ${format(endDate, 'yyyy/MM/dd')} ${formatHalfDay(value.endHalfDay)}`
    : startDate
      ? `${format(startDate, 'yyyy/MM/dd')} ${formatHalfDay(value.startHalfDay)} ~ ${endLabel}`
      : '';

  // 解析最小/最大日期限制
  const minDate = min ? parseISO(min) : undefined;
  const maxDate = max ? parseISO(max) : undefined;

  /**
   * 处理日期选择
   * 选择日期后保留原有的半天选择，仅更新日期部分
   */
  const handleDateSelect = (start: Date, end: Date) => {
    onChange({
      start: format(start, 'yyyy-MM-dd'),
      startHalfDay: value.startHalfDay || 'AM', // 保持原有半天选择，无则默认上午
      end: format(end, 'yyyy-MM-dd'),
      endHalfDay: value.endHalfDay || 'PM', // 保持原有半天选择，无则默认下午
    });
  };

  /**
   * 处理开始时间半天变化
   * 仅更新开始时间的半天部分
   */
  const handleStartHalfDayChange = (halfDay: HalfDay) => {
    onChange({
      ...value,
      startHalfDay: halfDay,
    });
  };

  /**
   * 处理结束时间半天变化
   * 仅更新结束时间的半天部分
   */
  const handleEndHalfDayChange = (halfDay: HalfDay) => {
    onChange({
      ...value,
      endHalfDay: halfDay,
    });
  };

  /**
   * 计算弹窗位置
   */
  const updatePosition = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const scrollY = window.scrollY;
      const scrollX = window.scrollX;
      
      // 检查底部空间是否足够
      const spaceBelow = window.innerHeight - rect.bottom;
      const popoverHeight = 400; // 预估高度
      
      // 默认显示在下方
      let top = rect.bottom + scrollY + 8;
      
      // 如果底部空间不足，且上方空间足够，则显示在上方
      if (spaceBelow < popoverHeight && rect.top > popoverHeight) {
        top = rect.top + scrollY - popoverHeight - 8;
      }

      setPopoverStyle({
        position: 'absolute',
        top: top,
        left: rect.left + scrollX,
        zIndex: 9999, // 确保高于大多数弹窗
      });
    }
  };

  /** 确认选择，关闭弹窗 */
  const handleConfirm = () => {
    setIsOpen(false);
  };

  /**
   * 清空选择
   * 重置为默认值：空日期 + 默认半天（上午/下午）
   */
  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation(); // 阻止事件冒泡，避免触发按钮点击
    onChange({
      start: '',
      startHalfDay: 'AM',
      end: '',
      endHalfDay: 'PM',
    });
  };

  // 点击外部关闭弹窗
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      // 检查点击是否在容器内或弹窗内
      const target = event.target as Node;
      const inContainer = containerRef.current && containerRef.current.contains(target);
      const inPopover = popoverRef.current && popoverRef.current.contains(target);

      if (!inContainer && !inPopover) {
        setIsOpen(false);
      }
    };
    
    // 更新位置监听
    const handleScroll = () => {
      if (isOpen) updatePosition();
    };
    
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    document.addEventListener('mousedown', handleClickOutside);
    
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // 打开时计算位置
  useEffect(() => {
    if (isOpen) {
      updatePosition();
    }
  }, [isOpen]);

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {/* 字段标签 */}
      {label && (
        <label className="block text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-1.5">
          {label}
        </label>
      )}

      <div className="relative">
        {/* 日期选择按钮 */}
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
          {/* 日历图标 */}
          <span className="text-gray-400 dark:text-gray-500 shrink-0">
            <Calendar size={14} />
          </span>
          {/* 显示文本：选中日期或占位符 */}
          <span className={`truncate flex-1 ${!displayText ? 'text-gray-400 dark:text-gray-600' : 'text-gray-900 dark:text-white'}`}>
            {displayText || `${startLabel} ~ ${endLabel}`}
          </span>
          {/* 清空按钮：仅在有值且未禁用时显示 */}
          {displayText && !disabled && (
            <span
              role="button"
              onClick={handleClear}
              className="p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full text-gray-400 transition-colors"
            >
              <X size={14} />
            </span>
          )}
        </button>

        {/* 日历弹窗面板 - 使用 Portal 渲染到 body */}
        {isOpen && !disabled && createPortal(
          <div 
            ref={popoverRef}
            style={popoverStyle}
            className="fixed animate-in fade-in zoom-in duration-200 origin-top-left shadow-xl rounded-lg"
          >
            <CalendarRangePanel
              startDate={startDate}
              endDate={endDate}
              onSelect={(start, end) => {
                handleDateSelect(start, end);
                setIsOpen(false);
              }}
              minDate={minDate}
              maxDate={maxDate}
              withHalfDay={true}
              startHalfDay={value.startHalfDay}
              endHalfDay={value.endHalfDay}
              onHalfDaySelect={(type, val) => {
                if (type === 'start') handleStartHalfDayChange(val);
                else handleEndHalfDayChange(val);
              }}
            />
          </div>,
          document.body
        )}

      </div>

      {/* 错误提示 */}
      {error && (
        <p className="mt-1 text-xs text-red-500 font-medium">{error}</p>
      )}
    </div>
  );
};
