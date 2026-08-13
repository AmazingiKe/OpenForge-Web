/**
 * ColorPickerField（shared 版）
 * 职责：预设色卡 + 可选色相滑块的颜色选择（机制）；纯受控，onChange 回调
 * 场景：标签 / 标记 / 设置等任意配色字段；统一住所避免各 feature 各写一套
 * 可替换性：预设色取 @/shared/types 的 PRESET_COLORS，色值算法取 colorUtils，单一来源
 */
import { Check } from 'lucide-react';
import { PRESET_COLORS } from '@/shared/types';
import { hslToHex } from '@/shared/utils/colorUtils';

interface ColorPickerFieldProps {
  value: string | null;
  onChange: (color: string) => void;
  label?: string;
  showHueSlider?: boolean;
  disabled?: boolean;
}

export function ColorPickerField({
  value,
  onChange,
  label,
  showHueSlider = false,
  disabled = false,
}: ColorPickerFieldProps) {
  return (
    <div className="space-y-2">
      {label ? (
        <label className="block text-xs font-medium text-slate-500">{label}</label>
      ) : null}

      {/* 预设色卡 */}
      <div className="flex flex-wrap gap-2">
        {PRESET_COLORS.map((color) => {
          const active = value === color.hex;
          return (
            <button
              key={color.hex}
              type="button"
              disabled={disabled}
              onClick={() => onChange(color.hex)}
              title={color.name}
              className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-all ${
                active ? 'border-slate-700 scale-110 shadow-sm' : 'border-transparent hover:scale-105'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
              style={{ backgroundColor: color.hex }}
            >
              {active ? <Check size={12} className="text-white" /> : null}
            </button>
          );
        })}
      </div>

      {/* 色相滑块（可选） */}
      {showHueSlider ? (
        <div className="flex items-center gap-3 pt-1">
          <input
            type="range"
            min="0"
            max="360"
            disabled={disabled}
            className="flex-1 h-2 rounded-lg appearance-none cursor-pointer disabled:opacity-50"
            style={{
              background:
                'linear-gradient(to right, hsl(0,70%,55%), hsl(60,70%,55%), hsl(120,70%,55%), hsl(180,70%,55%), hsl(240,70%,55%), hsl(300,70%,55%), hsl(360,70%,55%))',
            }}
            onChange={(e) => onChange(hslToHex(parseInt(e.target.value, 10), 70, 55))}
          />
          <div
            className="w-8 h-8 rounded-full border border-slate-200 shadow-sm shrink-0"
            style={{ backgroundColor: value || '#eee' }}
          />
        </div>
      ) : null}
    </div>
  );
}
