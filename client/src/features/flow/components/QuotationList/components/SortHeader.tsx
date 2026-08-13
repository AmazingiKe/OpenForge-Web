import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';
import type { SortField, SortDirection } from '../types';

interface SortHeaderProps {
  field: SortField;
  label: string;
  className?: string;
  sortField: SortField | null;
  sortDirection: SortDirection;
  onSortToggle: (field: SortField) => void;
}

/** 可排序表头单元格（三态：升/降/无） */
export function SortHeader({
  field,
  label,
  className = '',
  sortField,
  sortDirection,
  onSortToggle,
}: SortHeaderProps) {
  return (
    <th
      className={`px-4 py-3 text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors select-none text-nowrap ${className}`}
      onClick={() => onSortToggle(field)}
      title="点击进行上下排序"
    >
      <div className={`flex items-center gap-1 ${className.includes('text-center') || className.includes('justify-center') ? 'justify-center' : ''}`}>
        {label}
        <div className="flex flex-col ml-1 text-gray-300">
          {sortField === field && sortDirection === 'asc' ? (
            <ArrowUp size={10} className="text-blue-500" />
          ) : sortField === field && sortDirection === 'desc' ? (
            <ArrowDown size={10} className="text-blue-500" />
          ) : (
            <ArrowUpDown size={10} className="opacity-50" />
          )}
        </div>
      </div>
    </th>
  );
}
