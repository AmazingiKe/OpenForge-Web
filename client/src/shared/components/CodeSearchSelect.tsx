import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Hash, X } from 'lucide-react';

export interface CodeSearchSelectProps {
  existingCodes: string[];
  value: string;
  onChange: (code: string) => void;
  placeholder?: string;
}

/**
 * 通用编码搜索选择组件（用于 AI Provider 归类代码选择）
 */
export function CodeSearchSelect({
  existingCodes,
  value,
  onChange,
  placeholder = '选择或输入编码...',
}: CodeSearchSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState(value);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    setSearch(value);
  }, [value]);

  const filteredCodes = useMemo(() => {
    const s = search.toLowerCase();
    return existingCodes
      .filter((code) => code.toLowerCase().includes(s))
      .slice(0, 20);
  }, [existingCodes, search]);

  const isNewCode = search && !existingCodes.some(
    (code) => code.toLowerCase() === search.toLowerCase()
  );

  return (
    <div className="relative w-full" ref={containerRef}>
      <div
        className="w-full min-h-[42px] bg-gray-50 dark:bg-gray-900 border-b-2 border-gray-200 dark:border-gray-700 focus-within:border-black dark:focus-within:border-white transition-colors flex flex-wrap items-center gap-2 py-1 px-3 rounded-xl"
        onClick={() => inputRef.current?.focus()}
      >
        {value && !isOpen && (
          <div className="flex items-center gap-1.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded text-sm font-bold animate-in zoom-in-95 duration-150">
            <Hash size={12} />
            {value}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                setSearch('');
                setIsOpen(true);
              }}
              className="hover:text-red-500 ml-1"
            >
              <X size={12} />
            </button>
          </div>
        )}

        <input
          ref={inputRef}
          type="text"
          className="flex-1 min-w-[120px] bg-transparent outline-none font-medium text-sm dark:text-white placeholder-gray-400 dark:placeholder-gray-600"
          placeholder={value ? '' : placeholder}
          value={search}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && search.trim()) {
              e.preventDefault();
              onChange(search.trim());
              setSearch('');
              setIsOpen(false);
            }
            if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
          onBlur={() => {
            if (search && !isNewCode) {
              setSearch('');
            }
          }}
        />
      </div>

      {isOpen && (
        <div className="absolute z-50 w-full mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg max-h-60 overflow-auto">
          {filteredCodes.length > 0 && (
            <div className="py-1">
              {filteredCodes.map((code) => (
                <button
                  key={code}
                  className="w-full px-4 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2 transition-colors"
                  onClick={() => {
                    onChange(code);
                    setSearch('');
                    setIsOpen(false);
                  }}
                >
                  <Hash size={14} className="text-gray-400" />
                  <span className="font-medium dark:text-white">{code}</span>
                </button>
              ))}
            </div>
          )}
          {isNewCode && (
            <button
              className="w-full px-4 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2 text-blue-600 dark:text-blue-400 border-t border-gray-100 dark:border-gray-700 transition-colors"
              onClick={() => {
                onChange(search.trim());
                setSearch('');
                setIsOpen(false);
              }}
            >
              <Hash size={14} />
              <span className="font-medium">新建: {search.trim()}</span>
            </button>
          )}
          {!isNewCode && filteredCodes.length === 0 && search && (
            <div className="px-4 py-3 text-sm text-gray-400 text-center">
              无匹配结果
            </div>
          )}
        </div>
      )}
    </div>
  );
}
