import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Hash, X, Plus } from 'lucide-react';

export interface TaskSearchSelectProps {
  existingCodes: { code: string }[];
  selectedCode: string;
  onChange: (code: string) => void;
}

/**
 * Custom Searchable & Combined Task Select Component (Kind + Code)
 */
export function TaskSearchSelect({
  existingCodes,
  selectedCode,
  onChange,
}: TaskSearchSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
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

  const filteredCodes = useMemo(() => {
    const s = search.toLowerCase();
    return existingCodes
      .filter((item) => item.code.toLowerCase().includes(s))
      .slice(0, 50);
  }, [existingCodes, search]);

  const isNewCode = search && !existingCodes.some(item => item.code.toLowerCase() === search.toLowerCase());

  return (
    <div className="relative w-full" ref={containerRef}>
      <div
        className="w-full min-h-[42px] bg-surface-elevated dark:bg-gray-900 border-b-2 border-surface-border dark:border-gray-700 focus-within:border-black dark:focus-within:border-white transition-colors flex flex-wrap items-center gap-2 py-1 px-1"
        onClick={() => inputRef.current?.focus()}
      >
        {selectedCode && !isOpen && (
          <div className="flex items-center gap-1.5 bg-surface-base dark:bg-gray-800 text-text-base dark:text-gray-200 px-2 py-0.5 rounded text-sm font-bold animate-in zoom-in-95 duration-150">
            <Hash size={12} />
            {selectedCode}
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
          className="flex-1 min-w-[120px] bg-transparent outline-none font-bold text-lg dark:text-white placeholder-text-muted dark:placeholder-gray-600"
          placeholder={selectedCode ? '' : '选择或输入编码...'}
          value={search}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && search.trim()) {
              e.preventDefault();
              onChange(search.trim());
              setIsOpen(false);
              setSearch('');
            }
            if (e.key === 'Backspace' && !search && selectedCode) {
              onChange('');
            }
          }}
        />
      </div>

      {isOpen && (
        <div className="absolute top-full left-0 w-full mt-1 bg-surface-elevated dark:bg-gray-800 rounded-xl shadow-2xl border border-surface-border dark:border-gray-700 max-h-60 overflow-y-auto z-50 animate-in fade-in zoom-in-95 duration-200 custom-scrollbar">
          {isNewCode && (
            <button
              type="button"
              onClick={() => {
                onChange(search.trim());
                setIsOpen(false);
                setSearch('');
              }}
              className="w-full flex items-center gap-3 px-4 py-2 hover:bg-surface-base dark:hover:bg-gray-700 text-blue-600 dark:text-blue-400 transition-colors border-b border-surface-border dark:border-gray-700"
            >
              <Plus size={14} />
              <div className="font-bold text-sm">{'创建新编码 "' + search + '"'}</div>
            </button>
          )}

          <div className="p-1">
            {filteredCodes.map((item, idx) => (
              <button
                key={`${item.code}-${idx}`}
                type="button"
                onClick={() => {
                  onChange(item.code);
                  setIsOpen(false);
                  setSearch('');
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-surface-base dark:hover:bg-gray-700 transition-all group"
              >
                <Hash size={14} className="text-text-muted group-hover:text-black dark:group-hover:text-white" />
                <span className="font-bold text-sm text-text-secondary dark:text-gray-200 group-hover:text-black dark:group-hover:text-white">{item.code}</span>
              </button>
            ))}
            {filteredCodes.length === 0 && !isNewCode && (
              <div className="p-3 text-center text-xs text-text-muted">未找到匹配编码</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
