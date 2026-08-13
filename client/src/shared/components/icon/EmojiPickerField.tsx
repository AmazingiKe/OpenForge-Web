/**
 * EmojiPickerField
 * 职责：全局唯一的 emoji 选择字段（机制）；触发按钮 + 懒加载浮层 + 受控回调
 * 场景：标签 / 标记等任意「选 emoji 图标」场景，公共空间共用一个
 * 可替换性：纯受控；底层 emoji 库经 EmojiPickerPanel 懒加载，换库不影响调用方
 */
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

// 懒加载：emoji 库 chunk 仅在首次打开选择器时拉取
const EmojiPickerPanel = lazy(() => import('./EmojiPickerPanel'));

interface EmojiPickerFieldProps {
  value: string | null;
  onChange: (emoji: string | null) => void;
  label?: string;
  placeholder?: string;
  allowClear?: boolean;
}

export function EmojiPickerField({
  value,
  onChange,
  label,
  placeholder = '选择图标',
  allowClear = true,
}: EmojiPickerFieldProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handlePick = (emoji: string) => {
    onChange(emoji);
    setIsOpen(false);
  };

  return (
    <div className="relative" ref={containerRef}>
      {label ? (
        <label className="block text-xs font-medium text-slate-500 mb-1">{label}</label>
      ) : null}

      <div
        className={`w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm cursor-pointer flex items-center justify-between transition-all ${
          isOpen ? 'ring-2 ring-slate-400' : ''
        }`}
        onClick={() => setIsOpen((v) => !v)}
      >
        <div className="flex items-center gap-2 flex-1 overflow-hidden">
          {value ? (
            <>
              <span className="text-lg leading-none shrink-0">{value}</span>
              <span className="truncate text-slate-400 text-xs">已选图标</span>
            </>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {allowClear && value ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
              className="p-0.5 hover:bg-slate-100 rounded text-slate-400"
            >
              <X size={14} />
            </button>
          ) : null}
          <ChevronDown
            size={16}
            className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </div>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 z-[130]">
          <Suspense
            fallback={
              <div className="w-[320px] h-[380px] flex items-center justify-center bg-white border border-slate-200 rounded-lg shadow-xl text-xs text-slate-400">
                加载中…
              </div>
            }
          >
            <EmojiPickerPanel onPick={handlePick} />
          </Suspense>
        </div>
      )}
    </div>
  );
}
