/**
 * 职责: ECharts 通用封装（机制）—— 负责 init / setOption / resize / dispose 生命周期
 * 场景: 全局唯一的图表壳，业务通过 option(策略) 注入任意图表；禁止每处各写一套 init
 * 可替换性: 业务只依赖 option/height，图表库升级或替换只动本文件
 */
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import { useEffect, useRef } from "react";

interface Props {
  /** ECharts 配置项；业务侧（策略）构建 */
  option: EChartsOption;
  /** 高度（px 数字或 CSS 字符串）；宽度始终撑满父容器 */
  height?: number | string;
  className?: string;
  /** 是否在 setOption 时不与上次 option 合并（默认 true，整体替换避免脏残留） */
  notMerge?: boolean;
}

export function EChart({ option, height = 320, className, notMerge = true }: Props) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  // 初始化 + 自适应尺寸 + 卸载销毁（只跑一次）
  useEffect(() => {
    if (!elRef.current) {
      return;
    }
    const chart = echarts.init(elRef.current);
    chartRef.current = chart;

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(elRef.current);

    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  // option 变化时刷新
  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.setOption(option, notMerge);
    }
  }, [option, notMerge]);

  return <div ref={elRef} className={className} style={{ width: "100%", height }} />;
}
