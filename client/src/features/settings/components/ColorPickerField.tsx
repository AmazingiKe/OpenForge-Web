/**
 * 颜色选择器组件
 */

import React from 'react';
import { Check } from 'lucide-react';
import { PRESET_COLORS, hslToHex } from '../types';

interface ColorPickerFieldProps {
  label?: string;
  value: string;
  onChange: (color: string) => void;
  showHueSlider?: boolean;
  disabled?: boolean;
}

export const ColorPickerField: React.FC<ColorPickerFieldProps> = ({
  label,
  value,
  onChange,
  showHueSlider = true,
  disabled = false,
}) => {
  return (
    <div className="space-y-4">
      {label && (
        <label className="block text-xs font-bold text-text-muted uppercase select-none">
          {label}
        </label>
      )}

      {/* 预设色卡 */}
      <div className="flex flex-wrap gap-2 select-none">
        {PRESET_COLORS.map((color) => (
          <button
            key={color.hex}
            type="button"
            disabled={disabled}
            onClick={() => onChange(color.hex)}
            className={`
              w-7 h-7 rounded-full border-2 flex items-center justify-center
              transition-all duration-150
              ${value === color.hex
                ? 'border-black dark:border-white scale-110 shadow-sm'
                : 'border-transparent hover:scale-105'
              }
              ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
            `}
            style={{ backgroundColor: color.hex }}
            title={color.name}
          >
            {value === color.hex && <Check size={12} className="text-white" />}
          </button>
        ))}
      </div>

      {/* 色相滑块 */}
      {showHueSlider && (
        <div className="space-y-2 select-none">
          <label className="block text-xs font-bold text-text-muted uppercase select-none">
            自定义色相
          </label>
          <div className="flex items-center gap-4">
            <input
              type="range"
              min="0"
              max="360"
              disabled={disabled}
              className="flex-1 h-2 rounded-lg appearance-none cursor-pointer disabled:opacity-50"
              style={{
                background:
                  'linear-gradient(to right, hsl(0, 50%, 50%), hsl(60, 50%, 50%), hsl(120, 50%, 50%), hsl(180, 50%, 50%), hsl(240, 50%, 50%), hsl(300, 50%, 50%), hsl(360, 50%, 50%))',
              }}
              onChange={(e) => {
                const hue = parseInt(e.target.value);
                const hex = hslToHex(hue, 50, 50);
                onChange(hex);
              }}
            />
            <div
              className="w-10 h-10 rounded-full border border-surface-border shadow-sm shrink-0 transition-colors"
              style={{ backgroundColor: value || '#eee' }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
