/**
 * 职责: 通用环形饼图（机制）—— 渲染分类占比环, 支持中心总额标签与底部图例
 * 场景: 项目资金分析「制作类资金」「内部/额外」等占比展示
 * 可替换性: 数据/颜色/中心文字全由 props(策略)注入, 组件内不写任何业务判断
 */
import { useMemo } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import { useECharts } from '@/shared/hooks/useECharts';
import { CHART_COLORS } from '@/shared/constants/chartColors';
import { formatCurrency } from '../utils';

export interface DonutDatum {
  name: string;
  value: number;
  color: string;
  /** 透明度（外包子类等需要弱化时用）, 默认 1 */
  opacity?: number;
}

interface CostDonutChartProps {
  data: DonutDatum[];
  height?: number;
  /** 内/外半径, 默认 ['60%', '80%'] */
  radius?: [string, string];
  /** 中心标签: value 为已格式化字符串(如 ¥12.3w), title 为小标题 */
  centerLabel?: { title?: string; value: string };
  showLegend?: boolean;
}

// tooltip 回调入参的最小契约（避免 any）
interface PieTooltipParam {
  marker: string;
  name: string;
  value: number;
  percent: number;
}

export function CostDonutChart({
  data,
  height = 240,
  radius = ['60%', '80%'],
  centerLabel,
  showLegend = true,
}: CostDonutChartProps) {
  const dataKey = useMemo(() => data.map((d) => `${d.name}:${d.value}:${d.opacity ?? 1}`).join('|'), [data]);

  // 饼图中心 Y: 留出底部图例空间; ratio 作为唯一来源, 环心与中心文字都引用它
  const centerYRatio = showLegend ? 0.44 : 0.5;
  const centerY = `${centerYRatio * 100}%`;

  // 中心标签改用 graphic 双行文本(而非 title 组件): 每行各自 left:'center' 独立居中,
  // 规避 title 按「两行整体包围盒」居中时, 等宽数字与中文副标题字体量测不一致导致的水平偏移
  const centerLabelGraphic = useMemo(() => {
    if (!centerLabel) {
      return undefined;
    }
    const valueFontPx = 16;
    const titleFontPx = 10;
    const lineGapPx = 4;
    const hasTitle = Boolean(centerLabel.title);
    const blockHeightPx = hasTitle ? valueFontPx + lineGapPx + titleFontPx : valueFontPx;
    // 让双行文本块的垂直中心正好落在环心
    const blockTopPx = Math.round(height * centerYRatio - blockHeightPx / 2);
    const elements: Record<string, unknown>[] = [
      {
        type: 'text',
        left: 'center',
        top: blockTopPx,
        style: {
          text: centerLabel.value,
          textAlign: 'center',
          fill: '#0f172a',
          fontFamily: 'monospace',
          fontWeight: 700,
          fontSize: valueFontPx,
        },
      },
    ];
    if (hasTitle) {
      elements.push({
        type: 'text',
        left: 'center',
        top: blockTopPx + valueFontPx + lineGapPx,
        style: {
          text: centerLabel.title,
          textAlign: 'center',
          fill: CHART_COLORS.muted,
          fontWeight: 600,
          fontSize: titleFontPx,
        },
      });
    }
    return elements;
  }, [centerLabel?.value, centerLabel?.title, height, centerYRatio]);

  const option = useMemo<EChartsCoreOption>(() => {
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: '#fff',
        borderColor: CHART_COLORS.grid,
        borderWidth: 1,
        textStyle: { color: '#0f172a', fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as PieTooltipParam;
          return `${p.marker}${p.name}: <b>${formatCurrency(p.value)}</b> <span style="color:#94a3b8">(${p.percent}%)</span>`;
        },
      },
      legend: showLegend
        ? {
            bottom: 0,
            left: 'center',
            icon: 'circle',
            itemWidth: 8,
            itemHeight: 8,
            itemGap: 14,
            textStyle: { fontSize: 11, color: CHART_COLORS.muted, fontWeight: 600 },
          }
        : undefined,
      graphic: centerLabelGraphic,
      series: [
        {
          type: 'pie',
          radius,
          center: ['50%', centerY],
          avoidLabelOverlap: false,
          padAngle: 2,
          itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 },
          label: { show: false },
          labelLine: { show: false },
          emphasis: {
            scale: true,
            scaleSize: 6,
            itemStyle: { shadowBlur: 10, shadowColor: 'rgba(0,0,0,0.18)' },
          },
          data: data.map((d) => ({
            name: d.name,
            value: d.value,
            itemStyle: { color: d.color, opacity: d.opacity ?? 1 },
          })),
        },
      ],
      animationDuration: 500,
      animationEasing: 'cubicOut',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, radius, centerLabelGraphic, showLegend, centerY]);

  const ref = useECharts(option, [dataKey, showLegend], { useDirtyRect: false, notMerge: true });

  return <div ref={ref} style={{ width: '100%', height: `${height}px` }} />;
}
