/**
 * 任务颜色解析
 * 职责：根据 tag.phase + 项目配色 + 自定义颜色派生任务条最终配色
 * 场景：甘特任务条 / 标签池
 * 可替换性：纯函数，输入 tag + colorTheme + projectType
 */
import type { AdFlowColorTheme, AdFlowProjectType, AdFlowTag } from '@/shared/types/adflow';
import { ADFLOW_COLOR_SCHEMES, type AdFlowColorScheme } from '../constants';

export function resolveTaskColors(args: {
  tag: AdFlowTag | null;
  colorTheme: AdFlowColorTheme;
  projectType: AdFlowProjectType;
  /** 任务自定义颜色（仅 custom 标签会用到） */
  customColor?: string | null;
}): AdFlowColorScheme {
  const { tag, colorTheme, customColor } = args;
  const scheme = ADFLOW_COLOR_SCHEMES[colorTheme] ?? ADFLOW_COLOR_SCHEMES.gray;

  if (!tag) {
    return scheme.custom;
  }

  // 自定义标签：优先用 task.customColor → 否则 tag.color → 否则 scheme.custom
  if (tag.phase === 'custom') {
    const base = customColor || tag.color;
    if (base) {
      return { main: base, light: appendAlpha(base, 0x30), dark: base };
    }
    return scheme.custom;
  }

  return scheme[tag.phase] ?? scheme.custom;
}

// 给 hex 添加 alpha 通道（用于 light 派生）
function appendAlpha(hex: string, alpha: number): string {
  if (!hex.startsWith('#')) return hex;
  const a = alpha.toString(16).padStart(2, '0');
  if (hex.length === 7) return `${hex}${a}`;
  return hex;
}

/**
 * hex → rgba 字符串（用于 Liquid Glass 半透明效果）
 * @param hex `#3b82f6` 形式
 * @param alpha 0..1
 */
export function hexToRgba(hex: string, alpha: number): string {
  if (!hex || !hex.startsWith('#')) return `rgba(148, 163, 184, ${alpha})`;
  const h = hex.length === 4
    ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
    : hex;
  const r = parseInt(h.slice(1, 3), 16);
  const g = parseInt(h.slice(3, 5), 16);
  const b = parseInt(h.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
