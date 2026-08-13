/**
 * 职责: 通用成本矩形树图（机制）—— 面积=数值, 按值连续上色, 一眼定位最大块
 * 场景: 项目资金分析「镜头成本 Top 榜」等排名 + 占比双诉求场景
 * 可替换性: 数据/附加信息全由 props(策略)注入, 组件内不写任何业务判断
 */
import { useMemo } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import { useECharts } from '@/shared/hooks/useECharts';
import { CHART_COLORS, COST_HEAT_GRADIENT } from '@/shared/constants/chartColors';
import { formatCurrency } from '../utils';

export interface TreemapDatum {
  name: string;   // 块标签（如镜头号）
  value: number;  // 块面积依据（成本）
  extra?: string; // tooltip 附加说明（如 "3 环节"），业务注入
}

interface CostTreemapProps {
  data: TreemapDatum[];
  height?: number;
}

// treemap tooltip 回调入参最小契约（避免 any）
interface TreemapTooltipParam {
  name: string;
  value: number;
  data: TreemapDatum;
}

export function CostTreemap({ data, height = 240 }: CostTreemapProps) {
  const dataKey = useMemo(
    () => data.map((d) => `${d.name}:${d.value}:${d.extra ?? ''}`).join('|'),
    [data],
  );

  const option = useMemo<EChartsCoreOption>(() => {
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: '#fff',
        borderColor: CHART_COLORS.grid,
        borderWidth: 1,
        textStyle: { color: '#0f172a', fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as TreemapTooltipParam;
          const extra = p.data?.extra ? ` <span style="color:#94a3b8">(${p.data.extra})</span>` : '';
          return `${p.name}<br/><b>${formatCurrency(p.value)}</b>${extra}`;
        },
      },
      series: [
        {
          type: 'treemap',
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          // 按值连续上色：成本越高块越深
          colorMappingBy: 'value',
          color: COST_HEAT_GRADIENT as unknown as string[],
          itemStyle: { borderColor: '#fff', borderWidth: 2, gapWidth: 2, borderRadius: 4 },
          label: {
            show: true,
            // 白字 + 深色描边，浅块深块都可读
            formatter: (params: unknown) => {
              const p = params as TreemapTooltipParam;
              return `${p.name}\n${formatCurrency(p.value)}`;
            },
            fontSize: 11,
            fontWeight: 600,
            color: '#fff',
            textShadowColor: 'rgba(15,23,42,0.55)',
            textShadowBlur: 3,
            // 放不下的标签直接隐藏, 小碎块不再挤省略号(悬停 tooltip 仍可见)
            overflow: 'truncate',
            silent: false,
            minMargin: 2,
          },
          // 面积过小的块不渲染标签, 由 tooltip 兜底
          labelLayout: (params: { rect: { width: number; height: number } }) => {
            if (params.rect.width < 44 || params.rect.height < 26) {
              return { fontSize: 0 };
            }
            return {};
          },
          data: data.map((d) => ({ name: d.name, value: d.value, extra: d.extra })),
        },
      ],
      animationDuration: 500,
      animationEasing: 'cubicOut',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey]);

  const ref = useECharts(option, [dataKey], { useDirtyRect: false, notMerge: true });

  return <div ref={ref} style={{ width: '100%', height: `${height}px` }} />;
}
