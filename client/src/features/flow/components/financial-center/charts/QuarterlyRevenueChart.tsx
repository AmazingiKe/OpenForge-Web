/**
 * 职责: 季度营收 + 环比增长率双轴图 —— 柱(营收) + 线(增长率%) + 全年均线
 * 场景: 财务中心 TotalView 「Q1-Q4 营收趋势」卡片
 * 可替换性: 数据走 props, 不依赖任何 store; option 内联避免外部样式污染
 *
 * 设计要点:
 * - 双轴: 左 ¥ (万元), 右 % (环比/同比增长)
 * - markLine: 全年均值, 老板视角一眼判断超均/低均
 * - 跨年模式(combined): 前 4 季度柱体降透明, 强调"当年" vs "去年"
 * - 缺值(prev=0)增长率显示 null, 不画线段, 避免假同比
 */
import { useMemo } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import { useECharts } from '@/shared/hooks/useECharts';
import { CHART_COLORS } from '@/shared/constants/chartColors';

export interface QuarterlyRevenueDatum {
  name: string;           // 'Q1' / '2025 Q3'
  revenue: number;        // 元
  isPrevYear?: boolean;   // combined 模式下前一年的季度
}

interface QuarterlyRevenueChartProps {
  data: QuarterlyRevenueDatum[];
  viewRangeMode: 'single' | 'combined';
  /** 容器高度, 默认 240px */
  height?: number;
}

// 元 → 万 (展示用)
const toWan = (yuan: number): number => Number((yuan / 10000).toFixed(1));

// 计算环比增长率 % (idx=0 返回 null)
function computeGrowthRates(data: QuarterlyRevenueDatum[]): Array<number | null> {
  return data.map((d, idx) => {
    if (idx === 0) {
      return null;
    }
    const prev = data[idx - 1].revenue;
    if (prev <= 0) {
      return null;
    }
    const rate = ((d.revenue - prev) / prev) * 100;
    return Number(rate.toFixed(1));
  });
}

export function QuarterlyRevenueChart({
  data,
  viewRangeMode,
  height = 240,
}: QuarterlyRevenueChartProps) {
  // 值指纹: 仅在数据真实变化时才触发 option 重算, 防止父组件无关 state 变动引发图表闪烁
  const dataKey = useMemo(
    () => data.map((d) => `${d.name}:${d.revenue}:${d.isPrevYear ? 1 : 0}`).join('|'),
    [data],
  );

  const option = useMemo<EChartsCoreOption>(() => {
    const names = data.map((d) => d.name);
    const revenueWan = data.map((d) => toWan(d.revenue));
    const growthRates = computeGrowthRates(data);

    // 全年均值 (元 → 万)
    const validRevenues = data.filter((d) => d.revenue > 0);
    const avgWan = validRevenues.length > 0
      ? toWan(validRevenues.reduce((s, d) => s + d.revenue, 0) / validRevenues.length)
      : 0;

    // 柱体颜色: combined 模式前 4 季度降透明
    const revenueBars = data.map((d, idx) => {
      const isDim = viewRangeMode === 'combined' && d.isPrevYear;
      return {
        value: toWan(d.revenue),
        itemStyle: {
          color: isDim ? CHART_COLORS.muted : CHART_COLORS.income,
          opacity: isDim ? 0.55 : 1,
          borderRadius: [6, 6, 0, 0],
        },
      };
    });

    return {
      grid: {
        left: 48,
        right: 56,
        top: 48,
        bottom: 28,
        containLabel: false,
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: {
          // 用 line 取代 shadow: shadow 每次 mousemove 都填充矩形, 配合 dirty rect 易擦白
          type: 'line',
          animation: false,
          lineStyle: { color: CHART_COLORS.muted, type: 'dashed', width: 1 },
        },
        backgroundColor: '#fff',
        borderColor: CHART_COLORS.grid,
        borderWidth: 1,
        textStyle: { color: '#0f172a', fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = params as Array<{ axisValueLabel: string; seriesName: string; value: number | null; marker: string }>;
          const title = arr[0]?.axisValueLabel ?? '';
          const lines = arr.map((p) => {
            if (p.value === null || p.value === undefined) {
              return `${p.marker}${p.seriesName}: <span style="color:#94a3b8">—</span>`;
            }
            const unit = p.seriesName === '环比增长' ? '%' : 'w';
            const colorTag = p.seriesName === '环比增长' && p.value < 0 ? '#f43f5e' : '#0f172a';
            return `${p.marker}${p.seriesName}: <b style="color:${colorTag}">${p.value}${unit}</b>`;
          });
          return `<div style="font-weight:600;margin-bottom:4px">${title}</div>${lines.join('<br/>')}`;
        },
      },
      legend: {
        data: ['季度营收', '环比增长'],
        // 居中顶部, 避免与右轴 "增长率 (%)" 标题撞位
        left: 'center',
        top: 8,
        textStyle: { fontSize: 11, color: CHART_COLORS.muted, fontWeight: 600 },
        itemWidth: 10,
        itemHeight: 10,
        itemGap: 18,
      },
      xAxis: {
        type: 'category',
        data: names,
        axisLine: { lineStyle: { color: CHART_COLORS.grid } },
        axisTick: { show: false },
        axisLabel: { color: CHART_COLORS.muted, fontWeight: 600, fontSize: 11 },
      },
      yAxis: [
        {
          // 左轴: 营收 (万元); 全 0 时强制 min=0/max=10 保证坐标系不塌
          type: 'value',
          name: '营收 (¥w)',
          min: 0,
          max: revenueWan.every((v) => v <= 0) ? 10 : null,
          nameGap: 12,
          nameTextStyle: { color: CHART_COLORS.muted, fontSize: 10, fontWeight: 600, align: 'right' },
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: CHART_COLORS.grid, type: 'dashed' } },
          axisLabel: { color: CHART_COLORS.muted, fontSize: 10, formatter: '{value}w' },
        },
        {
          // 右轴: 增长率 (%); 全 null 时强制 [-50, 50] 区间
          type: 'value',
          name: '增长率 (%)',
          min: growthRates.every((v) => v === null) ? -50 : null,
          max: growthRates.every((v) => v === null) ? 50 : null,
          nameGap: 12,
          nameTextStyle: { color: CHART_COLORS.muted, fontSize: 10, fontWeight: 600, align: 'right' },
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { color: CHART_COLORS.muted, fontSize: 10, formatter: '{value}%' },
        },
      ],
      series: [
        {
          name: '季度营收',
          type: 'bar',
          yAxisIndex: 0,
          barMaxWidth: 36,
          data: revenueBars,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: CHART_COLORS.budget, type: 'dashed', width: 1.5 },
            label: {
              formatter: `全年均值 ${avgWan}w`,
              color: CHART_COLORS.budget,
              fontSize: 10,
              fontWeight: 600,
              position: 'insideEndTop',
            },
            data: [{ yAxis: avgWan }],
          },
        },
        {
          name: '环比增长',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbol: 'circle',
          symbolSize: 8,
          connectNulls: false,
          lineStyle: { color: CHART_COLORS.primary, width: 2.5 },
          itemStyle: { color: CHART_COLORS.primary, borderColor: '#fff', borderWidth: 2 },
          data: growthRates,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: CHART_COLORS.muted, type: 'dotted', width: 1 },
            label: { show: false },
            data: [{ yAxis: 0 }],
          },
        },
      ],
      animationDuration: 500,
      animationDurationUpdate: 300,
      animationEasing: 'cubicOut',
      animationEasingUpdate: 'cubicOut',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, viewRangeMode]);

  // 仅在指纹变化时触发 setOption, 避免父组件无关 re-render 引发动画重播
  // useDirtyRect=false: echarts v6 脏矩形渲染遇 tooltip axisPointer 会擦白 canvas, 此处不开
  const chartRef = useECharts(option, [dataKey, viewRangeMode], { useDirtyRect: false });

  return <div ref={chartRef} style={{ width: '100%', height: `${height}px` }} />;
}
