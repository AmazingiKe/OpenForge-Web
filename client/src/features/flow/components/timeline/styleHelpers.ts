/**
 * Timeline 样式与展示辅助函数
 * 职责：项目/部门颜色、名称、任务条样式等
 * 场景：供 Timeline 与 TimelineRow 等组件使用
 */

import type { CSSProperties } from 'react';
import type { Project } from '@/shared/types';
import { PRESET_COLORS } from '@/shared/types';
import { hashStringToUnitInterval, shiftColorHue } from '@/shared/utils/colorUtils';

export interface DepartmentLike {
  id: string;
  nameCn: string;
  code?: string;
  color?: string;
}

/** 根据项目 ID 获取项目 */
export function getProject(projects: Project[], id: string): Project | undefined {
  return projects.find((p) => p.id === id);
}

/** 解析部门颜色（预设名或 hex） */
export function getDeptColorDot(
  departmentCategories: DepartmentLike[] | null | undefined,
  deptId: string
): string {
  const list = Array.isArray(departmentCategories) ? departmentCategories : [];
  const dept = list.find((d) => d.id === deptId);
  const color = dept?.color ?? 'gray';
  const preset = PRESET_COLORS.find((p) => p.name === color);
  if (preset) return preset.hex;
  return color;
}

/** 根据部门 ID 获取部门名称 */
export function getDeptName(
  departmentCategories: DepartmentLike[] | null | undefined,
  deptId: string
): string {
  const list = Array.isArray(departmentCategories) ? departmentCategories : [];
  const dept = list.find((d) => d.id === deptId);
  return dept?.nameCn ?? deptId;
}

export interface ProjectStylesResult {
  className: string;
  style: CSSProperties;
}

// ============ 多段视觉归属（ADR-0009 v1.1） ============

/** 多段视觉生效的最小段数（单段任务样式完全不变） */
export const MULTI_SPAN_MIN_COUNT = 2;
/** unitId 派生色相偏移的最大角度（±，同项目色系内微调） */
export const MULTI_SPAN_HUE_SHIFT_MAX_DEG = 22;

/** 多段任务单条 bar 的归属视觉输入：unit 定派生色，非首段虚线 */
export interface SpanVisual {
  unitId: string;
  isFirstSpan: boolean;
}

/**
 * unitId → 同色系派生主题色（多段视觉唯一取色出口）
 * 职责：bar 底色/描边与段间连接线必须取同一个派生色，色相偏移公式只住这里
 */
export function getUnitDerivedTheme(
  colorTheme: string | undefined,
  unitId: string,
): string | undefined {
  if (!colorTheme) {
    return colorTheme;
  }
  const hueRatio = hashStringToUnitInterval(unitId);
  const shiftDeg = (hueRatio * 2 - 1) * MULTI_SPAN_HUE_SHIFT_MAX_DEG;
  return shiftColorHue(colorTheme, shiftDeg);
}

// ============ 企业微信审批事件样式 ============

/** sp_type → 颜色映射 */
export const WECOM_APPROVAL_COLORS: Record<number, string> = {
  1: '#5B8DEF',  // 请假 蓝
  3: '#F9A825',  // 出差 橙
  4: '#66BB6A',  // 外出 绿
  5: '#AB47BC',  // 加班 紫
  6: '#26C6DA',  // 调班 青
};

/** sp_type → 中文名 */
export const WECOM_APPROVAL_NAMES: Record<number, string> = {
  1: '请假',
  3: '出差',
  4: '外出',
  5: '加班',
  6: '调班',
};

/** 根据 sp_type 获取审批事件颜色，未知类型返回灰色 */
export function getWecomApprovalColor(spType: number): string {
  return WECOM_APPROVAL_COLORS[spType] ?? '#9E9E9E';
}

/** 根据 sp_type 获取审批事件名称 */
export function getWecomApprovalName(spType: number): string {
  return WECOM_APPROVAL_NAMES[spType] ?? `类型${spType}`;
}

/**
 * 把任意 CSS 颜色字符串注入 alpha 通道，统一输出 rgba/hsla
 *
 * 场景: colorTheme 来源多样 —— 项目用 `hsl(h, 70%, 50%)`、部门用预设名 'blue'、
 *       某些地方直存 hex `#3b82f6`。拼接字符串 alpha (`${color}1F`) 仅对 hex 安全，
 *       对 hsl / 名字 / 空值全部破功 → 任务条全灰或全透明。
 * 设计: 集中识别 → 集中加 alpha；输入识别失败一律兜底灰，保证 UI 永不消失。
 *
 * 输入支持:
 *   • #RRGGBB / #RGB / #RRGGBBAA
 *   • hsl(h, s%, l%)  → 注入 alpha 后输出 hsla
 *   • 预设色名（PRESET_COLORS）
 *
 * 兜底: rgba(161,161,170, alpha) ≈ zinc-400
 */
const FALLBACK_RGB: [number, number, number] = [161, 161, 170]; // zinc-400
export function toRgba(input: string | undefined | null, alpha: number): string {
  const fallback = `rgba(${FALLBACK_RGB.join(',')},${alpha})`;
  if (!input || typeof input !== 'string') return fallback;
  const s = input.trim();
  if (!s) return fallback;

  // 6 位 hex
  let m = s.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (m) {
    const [, r, g, b] = m;
    return `rgba(${parseInt(r, 16)},${parseInt(g, 16)},${parseInt(b, 16)},${alpha})`;
  }
  // 3 位 hex
  m = s.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
  if (m) {
    const [, r, g, b] = m;
    return `rgba(${parseInt(r + r, 16)},${parseInt(g + g, 16)},${parseInt(b + b, 16)},${alpha})`;
  }
  // 8 位 hex（含原 alpha，覆盖之）
  m = s.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})[0-9a-f]{2}$/i);
  if (m) {
    const [, r, g, b] = m;
    return `rgba(${parseInt(r, 16)},${parseInt(g, 16)},${parseInt(b, 16)},${alpha})`;
  }
  // hsl(h, s%, l%)
  m = s.match(/^hsl\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)%\s*,\s*(\d+(?:\.\d+)?)%\s*\)$/i);
  if (m) {
    const [, h, sat, l] = m;
    return `hsla(${h}, ${sat}%, ${l}%, ${alpha})`;
  }
  // 预设色名
  const preset = PRESET_COLORS.find((p) => p.name === s);
  if (preset) {
    const hex = preset.hex.slice(1);
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return fallback;
}

/**
 * 根据项目主题色与交互状态生成任务条样式（Apple Liquid Glass 风格）
 *
 * 设计语汇：
 *   - 浅色玻璃底（项目色 ~12% alpha） + 左侧色条强调，避免整条饱和色刺眼
 *   - 大圆角（rounded-xl）+ 软阴影（漫反射）+ 内反光（白色 inset highlight）
 *   - 深色文字保证对比度
 *   - 分组节点用更浅的浮层 + 实线描边，与单条任务条同源
 */
export function getProjectStyles(
  colorTheme: string | undefined,
  isInteract: boolean,
  isGroup: boolean,
  isSelected: boolean,
  spanVisual?: SpanVisual,
): ProjectStylesResult {
  const zIndex = isInteract ? 60 : 10;
  // 多段视觉归属（ADR-0009 v1.1）：同 unit 的段共享派生色；非首段虚线描边
  // 不传 spanVisual = 单段任务，视觉与既有完全一致
  let effectiveTheme = colorTheme;
  let borderStyle = 'solid';
  if (spanVisual && colorTheme) {
    effectiveTheme = getUnitDerivedTheme(colorTheme, spanVisual.unitId);
    if (!spanVisual.isFirstSpan) {
      borderStyle = 'dashed';
    }
  }
  // 一次解析，多次复用；alpha 由 toRgba 注入，兼容 hex / hsl / 预设名
  const fillLight = toRgba(effectiveTheme, 0.28);  // 单条任务底色
  const fillFaint = toRgba(effectiveTheme, 0.18);  // 分组容器底色
  const fillHair = toRgba(effectiveTheme, 0.25);   // 1px 描边色

  // 性能权衡：
  //   - border 用浏览器原生 border（专门优化，比 inset box-shadow 廉价得多）
  //   - 仅保留单层外部软阴影；交互时 blur 故意压到 10px，避免 width 逐帧重绘卡顿
  //   - 去掉顶部白 inset 高光（视觉收益小、绘制成本不低）
  const outerShadow = isInteract
    ? '0 4px 10px rgba(0,0,0,0.10)'
    : '0 2px 6px rgba(0,0,0,0.05)';

  // 阴影瞬切，避免拖动时 transition-shadow 与 transform 并行触发逐帧重绘
  // box-sizing: border-box 保证 1px 描边不撑大整体尺寸（避免与外部 layout 冲突）
  const baseClass = 'absolute top-0 left-0 rounded-xl overflow-hidden group/task box-border';
  const cursorClass = isGroup ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing';

  // 选中态：强描边 + 提亮一档 + 外发光环 + 抬层级（方案1）
  // 作为与 isInteract/isGroup 同级的视觉维度，并入此唯一出口；选中视觉不再外挂在 bar JSX
  if (isSelected) {
    // 选中语义优先：描边固定实线强调色，底色仍用派生色保持归属感
    const fillSelected = isGroup ? toRgba(effectiveTheme, 0.32) : toRgba(effectiveTheme, 0.42); // 提亮一档
    return {
      className: `${baseClass} ${cursorClass}`,
      style: {
        backgroundColor: fillSelected,
        border: '2px solid var(--color-timeline-selection)', // 强描边
        boxShadow: `0 0 0 3px color-mix(in srgb, var(--color-timeline-selection) 25%, transparent), ${outerShadow}`, // 外发光环 + 原软阴影
        color: '#27272a',
        zIndex: 70, // 选中条压在交互态(60)与普通态(10)之上
      },
    };
  }

  return {
    className: `${baseClass} ${cursorClass}`,
    style: {
      backgroundColor: isGroup ? fillFaint : fillLight,
      border: `1px ${borderStyle} ${fillHair}`,
      boxShadow: outerShadow,
      color: '#27272a', // zinc-800，深字对浅底
      zIndex,
    },
  };
}
