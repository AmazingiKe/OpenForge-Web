import { BadgeStyleProps } from '@/shared/types';

/**
 * 将 HSL 颜色转换为 HEX 格式
 * @param h 色相 (0-360)
 * @param s 饱和度 (0-100)
 * @param l 亮度 (0-100)
 * @returns HEX 颜色字符串
 */
export function hslToHex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number, k = (n + h / 30) % 12) =>
    l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
  return '#' + [f(0), f(8), f(4)]
    .map(x => Math.round(x * 255).toString(16).padStart(2, '0'))
    .join('');
}

/**
 * 字符串确定性散列到 [0, 1) 区间（FNV-1a）
 * 职责：同一输入永远得到同一值，供派生色等需要稳定随机感的场景
 * 场景：时间线多段任务按 unitId 派生色相偏移
 * 可替换性：纯函数无依赖，换散列算法只改此处
 */
export function hashStringToUnitInterval(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 0x100000000;
}

/** RGB(0-255) → HSL(h 0-360, s/l 0-100)，shiftColorHue 的 hex 分支内部使用 */
function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) {
    return { h: 0, s: 0, l: l * 100 };
  }
  const d = max - min;
  let s: number;
  if (l > 0.5) {
    s = d / (2 - max - min);
  } else {
    s = d / (max + min);
  }
  let h: number;
  if (max === rn) {
    let wrap = 0;
    if (gn < bn) {
      wrap = 6;
    }
    h = ((gn - bn) / d + wrap) * 60;
  } else if (max === gn) {
    h = ((bn - rn) / d + 2) * 60;
  } else {
    h = ((rn - gn) / d + 4) * 60;
  }
  return { h, s: s * 100, l: l * 100 };
}

/**
 * 在原色基础上偏移色相，保持饱和度/亮度不变
 * 职责：支持 hsl(h, s%, l%) 与 #RRGGBB 两种输入；无法识别时原样返回（永不破坏现有颜色）
 * 场景：时间线多段任务在项目色系内做同源微调
 * 可替换性：纯函数，色彩空间换 OKLCH 等只改此处
 */
export function shiftColorHue(color: string, deltaDeg: number): string {
  const hslMatch = color.trim().match(/^hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)$/i);
  if (hslMatch) {
    const h = (parseFloat(hslMatch[1]) + deltaDeg + 360) % 360;
    return `hsl(${h}, ${hslMatch[2]}%, ${hslMatch[3]}%)`;
  }
  const isHex = /^#[0-9A-Fa-f]{6}$/.test(color.trim());
  if (isHex) {
    const hex = color.trim();
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const { h, s, l } = rgbToHsl(r, g, b);
    const shifted = (h + deltaDeg + 360) % 360;
    return hslToHex(shifted, s, l);
  }
  return color;
}

/**
 * 根据颜色值获取 Badge 样式属性
 * @param color 颜色值（HEX 格式或空）
 * @returns Badge 样式属性对象
 */
export function getBadgeProps(color?: string): BadgeStyleProps {
  if (!color) {
    return {
      backgroundColor: 'var(--color-neutral-light)',
      color: 'var(--color-neutral-fallback)',
      borderColor: 'var(--color-neutral-pale)',
    };
  }

  const isHex = /^#[0-9A-Fa-f]{6}$/.test(color);

  if (!isHex) {
    return {
      backgroundColor: 'var(--color-neutral-light)',
      color: 'var(--color-neutral-fallback)',
      borderColor: 'var(--color-neutral-pale)',
    };
  }

  const r = parseInt(color.slice(1, 3), 16);
  const g = parseInt(color.slice(3, 5), 16);
  const b = parseInt(color.slice(5, 7), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;

  return {
    backgroundColor: `${color}20`,
    color: brightness > 128 ? color : color,
    borderColor: `${color}40`,
  };
}
