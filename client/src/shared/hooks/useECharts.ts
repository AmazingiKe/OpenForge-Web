/**
 * 职责: ECharts 在 React 内的薄封装 —— 按需注册模块 + 自动 resize + 自动 dispose
 * 场景: 所有要用 echarts 的卡片 / 仪表盘
 * 可替换性: 不依赖任何业务，输入 option，输出 callback ref；可替换为别的图表库实现
 *
 * 设计要点:
 * - 按需引入：避免全量 echarts (~1MB)，只挂载实际用到的图/组件/渲染器
 * - callback ref：挂载/卸载即时初始化与销毁，无需 useEffect 二次绑
 * - ResizeObserver：容器尺寸变化自动 resize（不依赖 window.resize）
 * - 浅比较 deps：option 引用变更自动 setOption，true 表示不合并旧 option
 */
import { useCallback, useEffect, useRef, type DependencyList } from 'react';
import * as echarts from 'echarts/core';
import {
  GaugeChart,
  LineChart,
  PieChart,
  BarChart,
  TreemapChart,
} from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  TitleComponent,
  LegendComponent,
  DatasetComponent,
  GraphicComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsCoreOption } from 'echarts/core';

// 最低像素比：低分屏(1x)下 canvas 画圆弧会锯齿，强制 ≥2x 超采样让饼图等曲线平滑
const MIN_DEVICE_PIXEL_RATIO = 2;

// 全局注册一次（多次调用幂等，echarts 内部做去重）
echarts.use([
  GaugeChart,
  LineChart,
  PieChart,
  BarChart,
  TreemapChart,
  GridComponent,
  TooltipComponent,
  TitleComponent,
  LegendComponent,
  DatasetComponent,
  GraphicComponent,
  CanvasRenderer,
]);

interface UseEChartsOptions {
  /** 主题名或自定义主题对象；默认无 */
  theme?: string | object;
  /** 是否使用脏矩形渲染（仅 canvas 有效，性能优化） */
  useDirtyRect?: boolean;
  /** 增量 setOption 时是否完全替换旧 option (true=替换, false=合并)；
   *  数据维度长度会变化的场景务必置 true, 否则旧 series/categories 会残留 */
  notMerge?: boolean;
}

/**
 * 把 echarts 实例绑到一个 DOM 上；返回 callback ref。
 *
 * @example
 * const chartRef = useECharts(option, [data]);
 * return <div ref={chartRef} className="w-full h-[180px]" />;
 */
export function useECharts(
  option: EChartsCoreOption,
  deps: DependencyList = [],
  opts: UseEChartsOptions = {},
) {
  const instanceRef = useRef<echarts.ECharts | null>(null);
  const observerRef = useRef<ResizeObserver | null>(null);
  // option 用 ref 保存，避免 callback ref 闭包过期
  const optionRef = useRef(option);
  optionRef.current = option;

  const setRef = useCallback((el: HTMLDivElement | null): void => {
    // 卸载：dispose 实例 + 断开 observer
    if (!el) {
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      if (instanceRef.current) {
        instanceRef.current.dispose();
        instanceRef.current = null;
      }
      return;
    }

    // 挂载：init + setOption + 监听容器尺寸
    const instance = echarts.init(el, opts.theme, {
      renderer: 'canvas',
      useDirtyRect: opts.useDirtyRect ?? true,
      // 低分屏强制 ≥2x 超采样，消除饼图圆弧锯齿
      devicePixelRatio: Math.max(window.devicePixelRatio || 1, MIN_DEVICE_PIXEL_RATIO),
    });
    instance.setOption(optionRef.current, opts.notMerge ?? false);
    instanceRef.current = instance;

    const observer = new ResizeObserver(() => {
      instance.resize();
    });
    observer.observe(el);
    observerRef.current = observer;
  }, [opts.theme, opts.useDirtyRect]);

  // deps 变化时增量 setOption（合并旧配置，避免 series 闪一下）
  useEffect(() => {
    if (instanceRef.current) {
      instanceRef.current.setOption(optionRef.current, opts.notMerge ?? false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return setRef;
}
