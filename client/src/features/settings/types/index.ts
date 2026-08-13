/**
 * 设置模块通用类型
 */

/** 基础设置项 */
export interface BaseItem {
  id: string;
  name: string;
  sort: number;
  isActive: boolean;
  color?: string;
  note?: string;
  createdAt?: string;
}

/** 树形设置项 */
export interface TreeItem extends BaseItem {
  parentId: string | null;
  level?: number;
}

/** 预设颜色 */
export interface PresetColor {
  name: string;
  hex: string;
}

export const PRESET_COLORS: readonly PresetColor[] = [
  { name: 'gray', hex: '#808080' },
  { name: 'blue', hex: '#4080bf' },
  { name: 'indigo', hex: '#404dbf' },
  { name: 'purple', hex: '#9540bf' },
  { name: 'pink', hex: '#bf4080' },
  { name: 'red', hex: '#bf4040' },
  { name: 'orange', hex: '#bf8040' },
  { name: 'amber', hex: '#bf9f40' },
  { name: 'emerald', hex: '#40bf80' },
  { name: 'cyan', hex: '#40bfbf' },
] as const;

/** HSL转HEX */
export function hslToHex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number, k = (n + h / 30) % 12) =>
    l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
  return (
    '#' +
    [f(0), f(8), f(4)]
      .map((x) => Math.round(x * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** 获取徽章样式 */
export function getBadgeStyle(color?: string): { style: React.CSSProperties; className: string } {
  if (color?.startsWith('#')) {
    return {
      style: {
        backgroundColor: `${color}15`,
        color: color,
        borderColor: `${color}30`,
      },
      className: 'border',
    };
  }

  const colorMap: Record<string, string> = {
    gray: 'bg-gray-50 text-gray-700 border-gray-200',
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
    pink: 'bg-pink-50 text-pink-700 border-pink-200',
    red: 'bg-red-50 text-red-700 border-red-200',
    orange: 'bg-orange-50 text-orange-700 border-orange-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    cyan: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  };

  return {
    style: {},
    className: `border ${colorMap[color || 'gray'] || colorMap.gray}`,
  };
}

/** API接口 */
export interface SettingApi<T> {
  getAll: () => Promise<T[]>;
  create: (data: Partial<T>) => Promise<T>;
  update: (id: string, data: Partial<T>) => Promise<T>;
  delete: (id: string) => Promise<void>;
}

/** Design Tokens - 统一视觉规范 */
export const DESIGN_TOKENS = {
  // 按钮
  button: {
    primary: 'bg-primary-dark text-text-inverse hover:bg-primary',
    secondary: 'text-text-secondary hover:bg-surface-base',
    danger: 'text-danger hover:bg-danger-light',
    ghost: 'text-text-muted hover:text-text-base',
  },
  // 输入框
  input: {
    base: 'w-full bg-surface-base border border-surface-border outline-none focus:ring-2 focus:ring-primary/10 text-text-base',
    rounded: 'rounded-lg',
  },
  // 状态标签
  status: {
    active: 'text-emerald-600 bg-emerald-50 hover:bg-emerald-100',
    inactive: 'text-text-muted bg-neutral-light hover:bg-neutral-pale',
  },
  // 表格
  table: {
    header: 'bg-surface-base',
    row: 'hover:bg-surface-base/50',
    border: 'border-surface-border',
  },
} as const;
