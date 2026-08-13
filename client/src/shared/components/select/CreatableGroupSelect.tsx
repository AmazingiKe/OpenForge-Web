/**
 * CreatableGroupSelect
 * 职责：可「选已有 / 输入新建」的分组归属选择器（机制）；返回一个 code 字符串
 * 场景：对标 flow 任务的 code 容器分类——给条目挑归属组，或即时建新组
 * 可替换性：纯受控；业务通过 options 注入已有组清单，不在控件内写死任何业务
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';

export interface GroupOption {
  value: string;       // 组 code（英文，实际存储值）
  label?: string;      // 展示名（如 code 翻译后的中文）；缺省回退 value
  count?: number;      // 该组已有条目数（仅展示）
  color?: string;      // 组色点（可选）
}

interface CreatableGroupSelectProps {
  value: string | null;
  onChange: (code: string | null) => void;
  options: GroupOption[];
  label?: string;
  placeholder?: string;
  allowClear?: boolean;
}

export function CreatableGroupSelect({
  value,
  onChange,
  options,
  label,
  placeholder = '选择或新建组',
  allowClear = true,
}: CreatableGroupSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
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

  const trimmed = query.trim();
  const filtered = useMemo(() => {
    const q = trimmed.toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.value.toLowerCase().includes(q));
  }, [options, trimmed]);

  // 输入了新 code 且与现有组不重名 → 提供「创建」入口
  const canCreate = trimmed.length > 0 && !options.some((o) => o.value === trimmed);

  const commit = (code: string | null) => {
    onChange(code);
    setIsOpen(false);
    setQuery('');
  };

  const selected = options.find((o) => o.value === value) ?? null;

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
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: selected?.color || '#94a3b8' }}
              />
              <span className="truncate text-slate-700">{selected?.label ?? value}</span>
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
        <div className="absolute top-full left-0 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-[130] p-1.5">
          <input
            autoFocus
            type="text"
            placeholder="输入组 code（英文）"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full px-2.5 py-1.5 mb-1.5 bg-slate-50 rounded-lg text-sm outline-none placeholder:text-slate-400"
          />

          <div className="max-h-48 overflow-y-auto">
            {canCreate ? (
              <button
                type="button"
                onClick={() => commit(trimmed)}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm text-slate-700 hover:bg-slate-100"
              >
                <Plus size={14} className="text-emerald-600" />
                <span className="truncate">
                  创建组 “<span className="font-semibold">{trimmed}</span>”
                </span>
              </button>
            ) : null}

            {filtered.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => commit(opt.value)}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm transition-colors ${
                  value === opt.value ? 'bg-slate-100' : 'hover:bg-slate-100'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: opt.color || '#94a3b8' }}
                />
                <span className="flex-1 text-left truncate text-slate-700">{opt.label ?? opt.value}</span>
                {typeof opt.count === 'number' ? (
                  <span className="text-[10px] text-slate-400">{opt.count}</span>
                ) : null}
                {value === opt.value ? <Check size={14} className="text-slate-700" /> : null}
              </button>
            ))}

            {filtered.length === 0 && !canCreate ? (
              <div className="text-xs text-slate-400 text-center py-3">暂无组</div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
