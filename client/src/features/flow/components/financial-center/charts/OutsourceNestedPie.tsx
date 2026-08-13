/**
 * 职责: 外包双层嵌套饼（强业务）—— 内层整包类型 + 外层子类, hover 高亮
 * 场景: 项目资金分析「外包投入」资金构成
 * 可替换性: 内/外两层数据由 props 注入; 双层结构为外包专属, 故独立成件不强行通用化
 */
import { useMemo } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import { useECharts } from '@/shared/hooks/useECharts';
import { CHART_COLORS } from '@/shared/constants/chartColors';
import { formatCurrency } from '../utils';
import type { DonutDatum } from './CostDonutChart';

interface OutsourceNestedPieProps {
  /** 内层: 整包类型 */
  categoryData: DonutDatum[];
  /** 外层: 子类 */
  subtypeData: DonutDatum[];
  height?: number;
}

interface PieTooltipParam {
  marker: string;
  name: string;
  value: number;
  percent: number;
}

export function OutsourceNestedPie({ categoryData, subtypeData, height = 300 }: OutsourceNestedPieProps) {
  const dataKey = useMemo(
    () =>
      [...categoryData, ...subtypeData].map((d) => `${d.name}:${d.value}:${d.opacity ?? 1}`).join('|'),
    [categoryData, subtypeData],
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
          const p = params as PieTooltipParam;
          return `${p.marker}${p.name}: <b>${formatCurrency(p.value)}</b> <span style="color:#94a3b8">(${p.percent}%)</span>`;
        },
      },
      series: [
        {
          name: '整包类型',
          type: 'pie',
          radius: ['0%', '42%'],
          center: ['50%', '50%'],
          label: { show: false },
          labelLine: { show: false },
          itemStyle: { borderColor: '#fff', borderWidth: 2 },
          emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(0,0,0,0.2)' } },
          data: categoryData.map((d) => ({
            name: d.name,
            value: d.value,
            itemStyle: { color: d.color, opacity: d.opacity ?? 1 },
          })),
        },
        {
          name: '子类',
          type: 'pie',
          radius: ['52%', '80%'],
          center: ['50%', '50%'],
          padAngle: 1,
          label: { show: false },
          labelLine: { show: false },
          itemStyle: { borderColor: '#fff', borderWidth: 1 },
          emphasis: {
            scale: true,
            scaleSize: 6,
            itemStyle: { shadowBlur: 10, shadowColor: 'rgba(0,0,0,0.18)' },
          },
          data: subtypeData.map((d) => ({
            name: d.name,
            value: d.value,
            itemStyle: { color: d.color, opacity: d.opacity ?? 0.85 },
          })),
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
