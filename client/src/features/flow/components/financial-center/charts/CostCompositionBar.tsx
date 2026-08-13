/**
 * 职责: 单行横向占比堆叠条（机制）—— 把若干分类按金额占比拼成一条, hover 出明细
 * 场景: 总资金走向「项目内所有直出构成」
 * 可替换性: 段数据(名称/金额/颜色)由 props 注入, 组件不关心业务语义
 */
import { useMemo } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import { useECharts } from '@/shared/hooks/useECharts';
import { CHART_COLORS } from '@/shared/constants/chartColors';
import { formatCurrency } from '../utils';

export interface CompositionSegment {
  name: string;
  value: number;
  color: string;
}

interface CostCompositionBarProps {
  segments: CompositionSegment[];
  height?: number;
}

interface BarTooltipParam {
  marker: string;
  seriesName: string;
  value: number;
}

export function CostCompositionBar({ segments, height = 96 }: CostCompositionBarProps) {
  // 仅渲染有金额的段, 圆角按可见段首尾计算
  const visible = useMemo(() => segments.filter((s) => s.value > 0), [segments]);
  const total = useMemo(() => visible.reduce((sum, s) => sum + s.value, 0) || 1, [visible]);
  const dataKey = useMemo(() => visible.map((s) => `${s.name}:${s.value}`).join('|'), [visible]);

  const option = useMemo<EChartsCoreOption>(() => {
    const lastIdx = visible.length - 1;
    return {
      grid: { left: 0, right: 0, top: 6, bottom: 0, containLabel: false },
      tooltip: {
        trigger: 'item',
        backgroundColor: '#fff',
        borderColor: CHART_COLORS.grid,
        borderWidth: 1,
        textStyle: { color: '#0f172a', fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as BarTooltipParam;
          const pct = ((p.value / total) * 100).toFixed(1);
          return `${p.marker}${p.seriesName}: <b>${formatCurrency(p.value)}</b> <span style="color:#94a3b8">(${pct}%)</span>`;
        },
      },
      legend: {
        bottom: 0,
        left: 'center',
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 16,
        textStyle: { fontSize: 10, color: CHART_COLORS.muted, fontWeight: 600 },
      },
      xAxis: { type: 'value', show: false, max: total },
      yAxis: { type: 'category', show: false, data: [''] },
      series: visible.map((s, i) => ({
        name: s.name,
        type: 'bar',
        stack: 'total',
        barWidth: 30,
        itemStyle: {
          color: s.color,
          borderRadius:
            i === 0 && i === lastIdx
              ? [6, 6, 6, 6]
              : i === 0
                ? [6, 0, 0, 6]
                : i === lastIdx
                  ? [0, 6, 6, 0]
                  : 0,
        },
        emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(0,0,0,0.2)' } },
        data: [s.value],
      })),
      animationDuration: 500,
      animationDurationUpdate: 300,
      animationEasing: 'cubicOut',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, total]);

  const ref = useECharts(option, [dataKey], { useDirtyRect: false, notMerge: true });

  return <div ref={ref} style={{ width: '100%', height: `${height}px` }} />;
}
