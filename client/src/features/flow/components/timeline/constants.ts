/**
 * Timeline 组件常量
 * 职责：定义 Timeline 相关的所有常量值
 * 场景：供 useTimeline、utils 与各子组件共享
 * 可替换性：纯常量文件，无运行时依赖
 */

// type-only 引用 shared 类型（与 shared/types 对 LinkStyle 的 type-only 引用互为镜像，无运行时循环）
import type { TimelineViewSettingsPref } from '@/shared/types';

// 布局尺寸
export const BASE_TASK_HEIGHT = 40;
export const TASK_GAP = 8;
export const ROW_PADDING = 12;
export const MONTH_HEADER_HEIGHT = 28;
export const DAY_HEADER_HEIGHT = 36;
export const HEADER_HEIGHT = MONTH_HEADER_HEIGHT + DAY_HEADER_HEIGHT;
export const SIDEBAR_WIDTH = 260;
export const BUFFER_DAYS = 20;

// 镜头资产库侧栏宽度（右侧常驻，拖入时间线排期）
export const ASSET_PANEL_WIDTH = 300;

// Minimap
export const MINIMAP_HEIGHT = 122;            // canvas 有效绘制高度（面板总高 - 标题栏 18px）
export const MINIMAP_PANEL_HEIGHT = 140;      // 浮动面板总高度（含标题栏）
export const MINIMAP_PANEL_WIDTH = 280;       // 浮动面板宽度
export const MINIMAP_GROUP_HEADER_HEIGHT = 32; // 与部门分组头部高度对齐
// Minimap 默认停靠位置（右下角偏移 px）与拖拽钳制下限
export const MINIMAP_DEFAULT_RIGHT = 12;
export const MINIMAP_DEFAULT_BOTTOM = 12;
export const MINIMAP_DRAG_MIN_OFFSET = 0;     // 钳制下限：面板任一边不出容器

// 日期刻度档位阈值（colWidth 像素）：≥ day 为日档，[week, day) 为周档，更小为月档
export const DATE_SCALE_DAY_MIN_COL_WIDTH = 25;
export const DATE_SCALE_WEEK_MIN_COL_WIDTH = 12;
// 日档内星期文案显示阈值（全名「周X」/ 短名「X」）
export const DAY_NAME_FULL_MIN_COL_WIDTH = 60;
export const DAY_NAME_SHORT_MIN_COL_WIDTH = 40;
// 「今天」参考竖线宽度（px）
export const TODAY_LINE_WIDTH = 2;
// hover 日期气泡相对鼠标的偏移（px）
export const HOVER_BUBBLE_OFFSET_X = 14;
export const HOVER_BUBBLE_OFFSET_Y = -32;
// 日档网格半日虚线显示阈值（列宽小于此值时省略）
export const HALF_DAY_GUIDE_MIN_COL_WIDTH = 40;

// 日期刻度档位：day=月+日（现状），week=月+周，month=年+月
export const DATE_SCALE_TIERS = {
  day: 'day',
  week: 'week',
  month: 'month',
} as const;
export type DateScaleTier = typeof DATE_SCALE_TIERS[keyof typeof DATE_SCALE_TIERS];

// 视图缩放限制（横向时间轴 / 纵向行高）
// 唯一定义：滚轮 handler 与底部 shelf 工具架共用，禁止散落硬编码
export const ZOOM_LIMITS = {
  horizontal: { min: 0.25, max: 1.5, step: 0.05 }, // 时间轴列宽缩放
  vertical: { min: 0.5, max: 1.5, step: 0.1 },     // 行高缩放
} as const;

// 星期文案
export const WEEK_DAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export const WEEK_DAYS_SHORT_CN = ['日', '一', '二', '三', '四', '五', '六'];

// 段间连接线样式（ADR-0009 v1.1）
// 唯一定义：工具栏切换器、个人配置默认值、path 策略表共用，禁止散落字面量
export const LINK_STYLES = {
  straight: 'straight',   // 直线
  bezier: 'bezier',       // 贝塞尔曲线
  orthogonal: 'orthogonal', // 正交折线
} as const;
export type LinkStyle = typeof LINK_STYLES[keyof typeof LINK_STYLES];

// 默认连接线样式（个人配置缺省时兜底）
export const DEFAULT_LINK_STYLE: LinkStyle = LINK_STYLES.straight;

// 连接线样式中文标签（工具栏 title / a11y 用）
export const LINK_STYLE_LABELS: Record<LinkStyle, string> = {
  straight: '直线',
  bezier: '贝塞尔曲线',
  orthogonal: '正交折线',
};

// timeline.viewSettings 缺省值（唯一住所：Timeline 接入与 legacy 迁移共用）
export const DEFAULT_TIMELINE_VIEW_SETTINGS: TimelineViewSettingsPref = {
  minimapVisible: true,
  minimapPosition: null,
  linkStyle: DEFAULT_LINK_STYLE,
};
