/**
 * 防抖备注输入组件
 * 解决频繁请求问题，无UI状态显示
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';

interface DebouncedNoteInputProps {
  value: string;
  onChange: (val: string) => void;
  rowId: string;
}

export const DebouncedNoteInput = React.memo(function DebouncedNoteInput({
  value,
  onChange,
  rowId
}: DebouncedNoteInputProps) {
  const [localValue, setLocalValue] = useState(value);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isFocusedRef = useRef(false);

  // 同步外部值变化（仅在非编辑状态时）
  useEffect(() => {
    if (!isFocusedRef.current) {
      setLocalValue(value);
    }
  }, [value]);

  // 清理定时器
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // 防抖保存逻辑 - 1秒后触发
  const debouncedSave = useCallback((newValue: string) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      onChange(newValue);
    }, 1000);
  }, [onChange]);

  // 处理输入变化
  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newValue = e.target.value;
    setLocalValue(newValue);
    debouncedSave(newValue);
  };

  // 自动调整高度
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [localValue]);

  // 处理聚焦
  const handleFocus = () => {
    isFocusedRef.current = true;
  };

  // 处理失焦 - 立即保存未保存的内容
  const handleBlur = () => {
    isFocusedRef.current = false;
    // 立即保存未保存的内容
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      if (localValue !== value) {
        onChange(localValue);
      }
    }
  };

  return (
    <textarea
      ref={textareaRef}
      value={localValue}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className="w-full bg-surface-base border border-surface-border rounded-lg p-2 text-xs text-text-secondary focus:border-black focus:bg-surface-elevated outline-none transition-all resize-none min-h-[42px] leading-relaxed overflow-hidden"
    />
  );
});
