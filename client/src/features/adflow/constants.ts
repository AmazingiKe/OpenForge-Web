/**
 * AdFlow 常量（唯一定义）
 * 职责：Phase / 配色方案 / 项目类型选项 / 默认值
 * 场景：标签池、甘特、项目配置弹窗共用
 * 可替换性：未来接 forge 系统字典后，仅本文件改为远端拉取
 */
import type {
  AdFlowColorTheme,
  AdFlowPhase,
  AdFlowProjectType,
} from '@/shared/types/adflow';

// ===========================================================================
// Phase（环节）
// ===========================================================================

export const ADFLOW_PHASES: AdFlowPhase[] = [
  'creative',
  'preproduction',
  'production',
  'postproduction',
];

// 默认值
export const ADFLOW_DEFAULT_PROJECT_TYPE: AdFlowProjectType = 'live-action';
export const ADFLOW_DEFAULT_COLOR_THEME: AdFlowColorTheme = 'gray';

// ===========================================================================
// 项目类型 → 环节中文名
// ===========================================================================

export interface AdFlowPhaseLabel {
  name: string;
  color: string;
  lightColor: string;
  darkColor: string;
}

// 实拍后期默认配置
const LIVE_ACTION_PHASE_BASE: Record<AdFlowPhase, AdFlowPhaseLabel> = {
  creative: { name: '创意', color: '#64748b', lightColor: '#f1f5f9', darkColor: '#475569' },
  preproduction: { name: '前期', color: '#78716c', lightColor: '#f5f5f4', darkColor: '#57534e' },
  production: { name: '拍摄', color: '#57534e', lightColor: '#fafaf9', darkColor: '#44403c' },
  postproduction: { name: '后期', color: '#3f3f46', lightColor: '#f4f4f5', darkColor: '#27272a' },
  custom: { name: '自定义', color: '#94a3b8', lightColor: '#f1f5f9', darkColor: '#64748b' },
};

// CG 动画配置
const CG_PHASE_BASE: Record<AdFlowPhase, AdFlowPhaseLabel> = {
  creative: { name: '创意', color: '#8b5cf6', lightColor: '#f5f3ff', darkColor: '#7c3aed' },
  preproduction: { name: '前期', color: '#a78bfa', lightColor: '#ede9fe', darkColor: '#8b5cf6' },
  production: { name: '制作', color: '#7c3aed', lightColor: '#f3e8ff', darkColor: '#6d28d9' },
  postproduction: { name: '后期', color: '#6366f1', lightColor: '#eef2ff', darkColor: '#4f46e5' },
  custom: { name: '自定义', color: '#a78bfa', lightColor: '#ede9fe', darkColor: '#8b5cf6' },
};

// 按项目类型选取基础 Phase 配置
export function getBasePhaseConfig(
  projectType: AdFlowProjectType,
): Record<AdFlowPhase, AdFlowPhaseLabel> {
  if (projectType === 'cg') return CG_PHASE_BASE;
  return LIVE_ACTION_PHASE_BASE;
}

// ===========================================================================
// 配色方案（colorTheme）
// ===========================================================================

export interface AdFlowColorScheme {
  main: string;
  light: string;
  dark: string;
}

export const ADFLOW_COLOR_SCHEMES: Record<
  AdFlowColorTheme,
  Record<AdFlowPhase, AdFlowColorScheme>
> = {
  gray: {
    creative: { main: '#64748b', light: '#f1f5f9', dark: '#475569' },
    preproduction: { main: '#78716c', light: '#f5f5f4', dark: '#57534e' },
    production: { main: '#57534e', light: '#fafaf9', dark: '#44403c' },
    postproduction: { main: '#3f3f46', light: '#f4f4f5', dark: '#27272a' },
    custom: { main: '#94a3b8', light: '#f1f5f9', dark: '#64748b' },
  },
  blue: {
    creative: { main: '#3b82f6', light: '#dbeafe', dark: '#2563eb' },
    preproduction: { main: '#60a5fa', light: '#e0f2fe', dark: '#3b82f6' },
    production: { main: '#2563eb', light: '#dbeafe', dark: '#1d4ed8' },
    postproduction: { main: '#1d4ed8', light: '#eff6ff', dark: '#1e40af' },
    custom: { main: '#60a5fa', light: '#dbeafe', dark: '#3b82f6' },
  },
  red: {
    creative: { main: '#ef4444', light: '#fee2e2', dark: '#dc2626' },
    preproduction: { main: '#f87171', light: '#fee2e2', dark: '#ef4444' },
    production: { main: '#dc2626', light: '#fee2e2', dark: '#b91c1c' },
    postproduction: { main: '#b91c1c', light: '#fef2f2', dark: '#991b1b' },
    custom: { main: '#f87171', light: '#fee2e2', dark: '#ef4444' },
  },
  green: {
    creative: { main: '#22c55e', light: '#dcfce7', dark: '#16a34a' },
    preproduction: { main: '#4ade80', light: '#dcfce7', dark: '#22c55e' },
    production: { main: '#16a34a', light: '#dcfce7', dark: '#15803d' },
    postproduction: { main: '#15803d', light: '#f0fdf4', dark: '#166534' },
    custom: { main: '#4ade80', light: '#dcfce7', dark: '#22c55e' },
  },
  yellow: {
    creative: { main: '#eab308', light: '#fef9c3', dark: '#ca8a04' },
    preproduction: { main: '#facc15', light: '#fef9c3', dark: '#eab308' },
    production: { main: '#ca8a04', light: '#fef9c3', dark: '#a16207' },
    postproduction: { main: '#a16207', light: '#fefce8', dark: '#854d0e' },
    custom: { main: '#facc15', light: '#fef9c3', dark: '#eab308' },
  },
  purple: {
    creative: { main: '#8b5cf6', light: '#f5f3ff', dark: '#7c3aed' },
    preproduction: { main: '#a78bfa', light: '#ede9fe', dark: '#8b5cf6' },
    production: { main: '#7c3aed', light: '#f3e8ff', dark: '#6d28d9' },
    postproduction: { main: '#6366f1', light: '#eef2ff', dark: '#4f46e5' },
    custom: { main: '#a78bfa', light: '#ede9fe', dark: '#8b5cf6' },
  },
};

export const ADFLOW_COLOR_THEME_OPTIONS: Array<{
  value: AdFlowColorTheme;
  label: string;
}> = [
  { value: 'gray', label: '灰色' },
  { value: 'blue', label: '蓝色' },
  { value: 'red', label: '红色' },
  { value: 'green', label: '绿色' },
  { value: 'yellow', label: '黄色' },
  { value: 'purple', label: '紫色' },
];

// ===========================================================================
// 项目类型选项
// ===========================================================================

export const ADFLOW_PROJECT_TYPE_OPTIONS: Array<{
  value: AdFlowProjectType;
  label: string;
}> = [
  { value: 'live-action', label: '实拍' },
  { value: 'cg', label: 'CG 动画' },
];

// ===========================================================================
// 派生工具
// ===========================================================================

// 合成 Phase 配置（基础 name + 当前配色方案）
export function buildPhaseConfig(
  colorTheme: AdFlowColorTheme,
  projectType: AdFlowProjectType,
): Record<AdFlowPhase, AdFlowPhaseLabel> {
  const base = getBasePhaseConfig(projectType);
  const scheme = ADFLOW_COLOR_SCHEMES[colorTheme] ?? ADFLOW_COLOR_SCHEMES.gray;
  const result: Record<AdFlowPhase, AdFlowPhaseLabel> = {} as never;
  (Object.keys(base) as AdFlowPhase[]).forEach((phase) => {
    const cfg = base[phase];
    const schemeColors = scheme[phase] ?? { main: cfg.color, light: cfg.lightColor, dark: cfg.darkColor };
    result[phase] = {
      name: cfg.name,
      color: schemeColors.main,
      lightColor: schemeColors.light,
      darkColor: schemeColors.dark,
    };
  });
  return result;
}

// ===========================================================================
// code 分组（统一容器）—— 标签按 code 归组，系统 code 即 phase 值
// ===========================================================================

// 未分组容器 sentinel（code 为空的标签归此）
export const ADFLOW_UNGROUPED_CODE = '__ungrouped__';

// code 直接作为显示名，不做任何映射
export function codeLabel(code: string, _projectType?: AdFlowProjectType): string {
  if (code === ADFLOW_UNGROUPED_CODE) return '未分组';
  return code;
}

// 系统分组的中文 code 及其固定排列顺序（与 tag_service._SYSTEM_GROUP_CODES 保持一致）
export const SYSTEM_GROUP_CODES = ['创意', '前期', '拍摄', '制作', '后期', '自定义'] as const;

// 容器排序：系统中文分组按环节顺序在前，自定义 code 字母序居中，未分组殿后
export function orderGroupKeys(keys: string[]): string[] {
  const systemKeys = SYSTEM_GROUP_CODES.filter((c) => keys.includes(c));
  const customKeys = keys
    .filter((k) => !(SYSTEM_GROUP_CODES as readonly string[]).includes(k) && k !== ADFLOW_UNGROUPED_CODE)
    .sort((a, b) => a.localeCompare(b));
  const tail: string[] = [];
  if (keys.includes(ADFLOW_UNGROUPED_CODE)) tail.push(ADFLOW_UNGROUPED_CODE);
  return [...systemKeys, ...customKeys, ...tail];
}

// ===========================================================================
// 撤销栈上限
// ===========================================================================

export const ADFLOW_MAX_UNDO = 50;

// ===========================================================================
// 甘特默认视图参数（移植自老 HTML）
// ===========================================================================

export const ADFLOW_GANTT_DEFAULT = {
  dayWidth: 20,
  labelWidth: 200,           // 与 flow timeline 260px 对齐，但 adflow 任务名更短
  monthHeaderHeight: 28,     // 月份行（与 flow MONTH_HEADER_HEIGHT 对齐）
  dayHeaderHeight: 36,       // 日期行（与 flow DAY_HEADER_HEIGHT 对齐）
  viewDays: 30,
  rowHeight: 32,
} as const;

// ===========================================================================
// 导出水印（项目名角标）
// ===========================================================================

// 水印落点：导出长图的左下 / 右下角
export type AdFlowWatermarkCorner = 'bottom-left' | 'bottom-right';

// 默认角标位置
export const ADFLOW_DEFAULT_WATERMARK_CORNER: AdFlowWatermarkCorner = 'bottom-right';

// 位置偏好持久化 key（localStorage，跨会话记住上次选择）
export const ADFLOW_WATERMARK_CORNER_KEY = 'adflow:watermark-corner';

// 水印品牌前缀：最终文案 = `${brand} · ${项目名}`
export const ADFLOW_WATERMARK_BRAND = 'OpenForge';

// 品牌与项目名之间的分隔符
export const ADFLOW_WATERMARK_SEPARATOR = ' · ';

// ===========================================================================
// 甘特视图缩放（横向时间密度 / 纵向行高）
// ===========================================================================

// 缩放区间（唯一定义：滚轮 handler、底部滑轨、预设按钮共用，禁止散落硬编码）
// 语义：1 = 当前自适应基准；>1 放大（更稀疏），<1 缩小（更密集）
export const ADFLOW_ZOOM_LIMITS = {
  horizontal: { min: 0.5, max: 4, step: 0.1 }, // 时间轴日格宽缩放
  vertical: { min: 0.6, max: 2.5, step: 0.1 }, // 行高缩放
} as const;

// 缩放默认值（=自适应基准，向下兼容旧行为）
export const ADFLOW_ZOOM_DEFAULT = { horizontal: 1, vertical: 1 } as const;

// 缩放预设档位（一键回适应 / 放大一档）
export const ADFLOW_ZOOM_PRESET = {
  fit: 1, // 适应容器（基准）
  comfortable: 1.6, // 舒适密度（长项目防拥挤）
} as const;

// ===========================================================================
// 导出分辨率档位（pixelRatio）
// ===========================================================================

export interface AdFlowExportResolution {
  value: number; // pixelRatio 倍率
  label: string; // 下拉显示名
}

// 固定档位（唯一定义：下拉与导出共用）
export const ADFLOW_EXPORT_RESOLUTIONS: AdFlowExportResolution[] = [
  { value: 1, label: '标清 1x' },
  { value: 2, label: '高清 2x' },
  { value: 3, label: '超清 3x' },
  { value: 4, label: '打印 4x' },
];

// 默认分辨率档位
export const ADFLOW_DEFAULT_EXPORT_PIXEL_RATIO = 2;

// 分辨率偏好持久化 key（localStorage，跨会话记住上次选择）
export const ADFLOW_EXPORT_PIXEL_RATIO_KEY = 'adflow:export-pixel-ratio';
