/**
 * 段间连接线 path 策略（ADR-0009 v1.1）
 * 职责：把两端点坐标翻译成 SVG path 的 d 字符串，每种样式一个纯函数
 * 场景：MultiSpanLinkLayer 渲染 <path> 时按个人配置选取的 LinkStyle 取对应 builder
 * 可替换性：机制(渲染 path)与策略(样式公式)分离——新增样式只在此表加一行，渲染层零改动
 */
import { LINK_STYLES, type LinkStyle } from './constants';

/** 连接线两端点（前段右缘中点 → 后段左缘中点），坐标已含交互偏移 */
export interface LinkEndpoints {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** 贝塞尔水平控制点张力（0.5 = 控制点落于两端水平中线，进出最顺） */
const BEZIER_TENSION = 0.5;

/**
 * 样式 → path d 构造器（唯一住所）
 * - straight：直连
 * - bezier：水平进出的三次贝塞尔，跨泳道时柔和过渡
 * - orthogonal：中点分段的直角折线，工程/甘特依赖线风
 */
export const SPAN_LINK_PATH_BUILDERS: Record<LinkStyle, (p: LinkEndpoints) => string> = {
  [LINK_STYLES.straight]: ({ x1, y1, x2, y2 }) => {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  },
  [LINK_STYLES.bezier]: ({ x1, y1, x2, y2 }) => {
    const dx = (x2 - x1) * BEZIER_TENSION;
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  },
  [LINK_STYLES.orthogonal]: ({ x1, y1, x2, y2 }) => {
    const midX = (x1 + x2) / 2;
    return `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
  },
};

/** 取某样式的 path 构造器；未知样式兜底直线（快速失败前的安全默认） */
export function buildSpanLinkPath(style: LinkStyle, endpoints: LinkEndpoints): string {
  const builder = SPAN_LINK_PATH_BUILDERS[style];
  if (builder) {
    return builder(endpoints);
  }
  return SPAN_LINK_PATH_BUILDERS[LINK_STYLES.straight](endpoints);
}
