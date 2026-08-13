/**
 * 单价输入组件
 */
import React from 'react';
import { Plus, Minus } from 'lucide-react';

interface PriceInputProps {
  value: number;
  onChange: (val: number) => void;
}

export const PriceInput = React.memo(function PriceInput({ value, onChange }: PriceInputProps) {
  return (
    <div className="flex items-center gap-1 group/price">
      <button 
        onClick={() => onChange(Math.max(0, value - 100))}
        className="w-6 h-6 flex items-center justify-center rounded-full bg-surface-elevated border border-surface-border text-text-muted hover:text-black hover:border-black hover:shadow-sm transition-all active:scale-90"
      >
        <Minus size={12} />
      </button>
      
      <div className="relative">
        <input
          type="number"
          value={value}
          onChange={(e) => {
            const val = parseFloat(e.target.value);
            onChange(isNaN(val) ? 0 : val);
          }}
          onKeyDown={(e) => {
            if (['e.key', 'E', '+'].includes(e.key)) e.preventDefault();
          }}
          className="w-20 h-7 bg-surface-base border border-surface-border rounded-lg px-1 text-center text-xs font-mono font-bold text-text-base outline-none transition-all focus:border-black focus:bg-surface-elevated [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        />
      </div>

      <button 
        onClick={() => onChange(value + 100)}
        className="w-6 h-6 flex items-center justify-center rounded-full bg-surface-elevated border border-surface-border text-text-muted hover:text-black hover:border-black hover:shadow-sm transition-all active:scale-90"
      >
        <Plus size={12} />
      </button>
    </div>
  );
});
