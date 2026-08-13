/**
 * 防抖名称输入组件
 * 用于编辑 WorkUnit.name
 */
import React, { useState, useRef, useEffect } from 'react';

interface DebouncedNameInputProps {
  value: string;
  onChange: (val: string) => void;
  rowId: string;
}

export const DebouncedNameInput = React.memo(function DebouncedNameInput({
  value,
  onChange,
  rowId
}: DebouncedNameInputProps) {
  const [localValue, setLocalValue] = useState(value);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setLocalValue(value);
    }
  }, [value]);

  // 自动调整高度
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [localValue]);

  const handleBlur = () => {
    isFocusedRef.current = false;
    if (localValue !== value) {
      onChange(localValue);
    }
  };

  return (
    <textarea
      ref={textareaRef}
      value={localValue}
      onChange={(e) => setLocalValue(e.target.value)}
      onFocus={() => { isFocusedRef.current = true; }}
      onBlur={handleBlur}
      placeholder="输入流水名称..."
      className="w-full bg-surface-base border border-surface-border rounded-lg p-2 text-[15px] text-text-secondary focus:border-black focus:bg-surface-elevated outline-none transition-all resize-none min-h-[42px] leading-relaxed overflow-hidden text-center"
    />
  );
});
